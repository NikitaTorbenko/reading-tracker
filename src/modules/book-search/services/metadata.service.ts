import { z } from 'zod';
import { isValidIsbn, normalizeIsbn } from '../utils/isbn';
import { reportExternalNetworkResult } from '../../../shared/composables/useNetworkStatus';

export type BookMetadataSource = 'metadatadev' | 'openlibrary';

export interface BookMetadata {
  source: BookMetadataSource;
  title: string;
  author: string;
  isbn?: string;
  publisher?: string;
  year?: number;
  pages?: number;
  genres: string[];
  description?: string;
  coverUrl?: string;
}

const editionSchema = z.object({
  title: z.string().min(1),
  authors: z.array(z.object({ name: z.string() })).optional(),
  publishers: z.array(z.string()).optional(),
  publish_date: z.string().optional(),
  number_of_pages: z.number().int().positive().optional(),
  subjects: z.array(z.string()).optional(),
  covers: z.array(z.number().int().positive()).optional(),
});

const searchDocSchema = z.object({
  title: z.string().min(1),
  author_name: z.array(z.string()).optional(),
  first_publish_year: z.number().int().optional(),
  isbn: z.array(z.string()).optional(),
  publisher: z.array(z.string()).optional(),
  number_of_pages_median: z.number().int().positive().optional(),
  subject: z.array(z.string()).optional(),
  cover_i: z.number().int().positive().optional(),
});

const searchResponseSchema = z.object({
  docs: z.array(searchDocSchema),
});

const metadataDevBookSchema = z.object({
  isbn: z.string().nullable().optional(),
  title: z.string().min(1),
  author: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  cover_url: z.string().url().nullable().optional(),
  genres: z.array(z.string()).nullable().optional(),
  page_count: z.number().int().positive().nullable().optional(),
  release_year: z.number().int().nullable().optional(),
  publisher: z.string().nullable().optional(),
  published_date: z.string().nullable().optional(),
});

const metadataDevSearchSchema = z.object({
  books: z.array(metadataDevBookSchema),
});

function coverUrlFromId(id: number | undefined): string | undefined {
  return id ? `https://covers.openlibrary.org/b/id/${id}-M.jpg` : undefined;
}

function coverUrlFromIsbn(isbn: string): string {
  return `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg`;
}

function normalizeCoverUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const httpsUrl = url.replace(/^http:\/\//, 'https://');
  return /^https:\/\//.test(httpsUrl) ? httpsUrl : undefined;
}

function yearFromDate(raw: string | undefined): number | undefined {
  const match = /\b(\d{4})\b/.exec(raw ?? '');
  return match ? Number(match[1]) : undefined;
}

function limitText(value: string | undefined, max: number): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed.length > max ? trimmed.slice(0, max).trim() : trimmed;
}

/** Keeps external metadata within the library's schema limits so saving never fails silently. */
export function truncateMetadata(raw: BookMetadata): BookMetadata {
  return {
    ...raw,
    title: limitText(raw.title, 200) ?? 'Без названия',
    author: limitText(raw.author, 160) ?? 'Неизвестный автор',
    isbn: limitText(raw.isbn, 32),
    publisher: limitText(raw.publisher, 120),
    genres: raw.genres
      .map((item) => limitText(item, 60))
      .filter((item): item is string => Boolean(item))
      .slice(0, 6),
  };
}

function foldText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function mapOpenLibraryDoc(doc: z.infer<typeof searchDocSchema>): BookMetadata {
  const docIsbn = doc.isbn?.find((v) => isValidIsbn(v));
  return truncateMetadata({
    source: 'openlibrary',
    title: doc.title,
    author: doc.author_name?.[0] ?? 'Неизвестный автор',
    isbn: docIsbn ? normalizeIsbn(docIsbn) : undefined,
    publisher: doc.publisher?.[0],
    year: doc.first_publish_year,
    pages: doc.number_of_pages_median,
    genres: (doc.subject ?? []).slice(0, 6),
    coverUrl: coverUrlFromId(doc.cover_i),
  });
}

export function mapMetadataDevBook(
  raw: z.infer<typeof metadataDevBookSchema>,
  fallbackIsbn?: string,
): BookMetadata {
  const isbn =
    raw.isbn && isValidIsbn(raw.isbn)
      ? normalizeIsbn(raw.isbn)
      : fallbackIsbn && isValidIsbn(fallbackIsbn)
        ? normalizeIsbn(fallbackIsbn)
        : undefined;
  return truncateMetadata({
    source: 'metadatadev',
    title: raw.title,
    author: raw.author ?? 'Неизвестный автор',
    isbn,
    publisher: raw.publisher ?? undefined,
    year: yearFromDate(raw.published_date ?? undefined) ?? raw.release_year ?? undefined,
    pages: raw.page_count ?? undefined,
    genres: (raw.genres ?? []).slice(0, 6),
    description: limitText(raw.description ?? undefined, 2000),
    coverUrl: normalizeCoverUrl(raw.cover_url ?? undefined),
  });
}

/** Splits a free-form query into likely title/author pairs for catalogs that require them. */
export function queryCandidates(query: string): Array<{ title: string; author?: string }> {
  const text = query.trim();
  const words = text.split(/\s+/).filter(Boolean);
  const candidates: Array<{ title: string; author?: string }> = [{ title: text }];
  const seen = new Set([`${foldText(text)}|`]);
  const add = (title: string, author?: string) => {
    const key = `${foldText(title)}|${foldText(author ?? '')}`;
    if (!title || seen.has(key)) return;
    seen.add(key);
    candidates.push({ title, author });
  };
  if (words.length >= 3) {
    // "Соль и вино Альда Дио" -> title "Соль и вино", author "Альда Дио".
    add(words.slice(0, -2).join(' '), words.slice(-2).join(' '));
    // "Дюна Фрэнк Герберт" -> title "Дюна", author "Фрэнк Герберт".
    add(words[0], words.slice(1).join(' '));
  }
  if (words.length >= 3) {
    // "Пост сдал Стивен Кинг" -> title "Пост сдал", author "Стивен Кинг".
    add(words.slice(0, -1).join(' '), words.slice(-1).join(' '));
  }
  return candidates;
}

/** Merges provider results, preferring earlier sources and filling blanks from later ones. */
export function mergeMetadataResults(...groups: BookMetadata[][]): BookMetadata[] {
  const index = new Map<string, BookMetadata>();
  const result: BookMetadata[] = [];
  for (const group of groups) {
    for (const item of group) {
      const author = item.author === 'Неизвестный автор' ? '' : foldText(item.author);
      const key = item.isbn
        ? `isbn:${item.isbn}|${foldText(item.title)}`
        : `title:${foldText(item.title)}|${author}`;
      const existing = index.get(key);
      if (!existing) {
        index.set(key, item);
        result.push(item);
        continue;
      }
      // Same book from another provider: fill missing fields without fabricating values.
      if (existing.author === 'Неизвестный автор' && item.author !== 'Неизвестный автор') {
        existing.author = item.author;
      }
      existing.isbn ??= item.isbn;
      existing.publisher ??= item.publisher;
      existing.year ??= item.year;
      existing.pages ??= item.pages;
      existing.description ??= item.description;
      existing.coverUrl ??= item.coverUrl;
      for (const genre of item.genres) {
        if (existing.genres.length >= 6) break;
        if (!existing.genres.some((g) => foldText(g) === foldText(genre))) {
          existing.genres.push(genre);
        }
      }
    }
  }
  return result;
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    reportExternalNetworkResult(true);
    return response;
  } catch (error) {
    if (error instanceof TypeError || error instanceof DOMException) {
      reportExternalNetworkResult(false);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function firstError(settled: PromiseSettledResult<unknown>[]): Promise<void> {
  const rejected = settled.find((item): item is PromiseRejectedResult => item.status === 'rejected');
  if (rejected) throw rejected.reason;
}

/**
 * Optional online lookup. Never blocks local library workflows.
 * Keyless Google Books API has a global daily quota of 0, so the primary catalog is
 * api.metadata.dev (CORS-open, covers Russian editions well), with Open Library as fallback.
 */
export const metadataService = {
  async fetchByIsbn(rawIsbn: string): Promise<BookMetadata | null> {
    const isbn = normalizeIsbn(rawIsbn);
    if (!isValidIsbn(isbn)) return null;
    const settled = await Promise.allSettled([
      this.fetchMetadataDevByIsbn(isbn),
      this.fetchOpenLibraryByIsbn(isbn),
      this.fetchOpenLibrarySearch(`isbn:${isbn}`, 1),
    ]);
    const results = [
      settled[0].status === 'fulfilled' ? settled[0].value : null,
      settled[1].status === 'fulfilled' ? settled[1].value : null,
      settled[2].status === 'fulfilled' ? settled[2].value[0] : null,
    ].filter((v): v is BookMetadata => Boolean(v));
    if (!results.length) {
      if (settled.every((item) => item.status === 'rejected')) await firstError(settled);
      return null;
    }
    const primary = mergeMetadataResults(results)[0] ?? null;
    // Some ISBN records omit the author; try an exact-title lookup and use it only if unambiguous.
    if (primary && primary.author === 'Неизвестный автор') {
      try {
        const byTitle = await this.fetchMetadataDevSearch(primary.title);
        const exactAuthors = new Set(
          byTitle
            .filter((item) => foldText(item.title) === foldText(primary.title))
            .map((item) => item.author)
            .filter((author) => author !== 'Неизвестный автор'),
        );
        if (exactAuthors.size === 1) {
          primary.author = [...exactAuthors][0]!;
        }
      } catch {
        // Enrichment is optional; keep the verified ISBN record.
      }
    }
    return primary;
  },

  async fetchMetadataDevByIsbn(isbn: string): Promise<BookMetadata | null> {
    const response = await fetchWithTimeout(
      `https://api.metadata.dev/books/${encodeURIComponent(isbn)}`,
      10000,
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Сервис метаданных вернул ошибку ${response.status}.`);
    const parsed = metadataDevBookSchema.safeParse(await response.json());
    return parsed.success ? mapMetadataDevBook(parsed.data, isbn) : null;
  },

  async fetchOpenLibraryByIsbn(isbn: string): Promise<BookMetadata | null> {
    const response = await fetchWithTimeout(
      `https://openlibrary.org/isbn/${encodeURIComponent(isbn)}.json`,
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Сервис метаданных вернул ошибку ${response.status}.`);
    const parsed = editionSchema.safeParse(await response.json());
    if (!parsed.success) return null;
    const data = parsed.data;
    return truncateMetadata({
      source: 'openlibrary',
      title: data.title,
      author: data.authors?.[0]?.name ?? 'Неизвестный автор',
      isbn,
      publisher: data.publishers?.[0],
      year: yearFromDate(data.publish_date),
      pages: data.number_of_pages,
      genres: (data.subjects ?? []).slice(0, 6),
      coverUrl: data.covers?.[0] ? coverUrlFromId(data.covers[0]) : coverUrlFromIsbn(isbn),
    });
  },

  async search(query: string, limit = 10): Promise<BookMetadata[]> {
    const q = query.trim();
    if (!q) return [];
    const isbnCandidate = normalizeIsbn(q);
    if (isValidIsbn(isbnCandidate)) {
      const byIsbn = await this.fetchByIsbn(isbnCandidate);
      return byIsbn ? [byIsbn] : [];
    }
    const tasks: Array<Promise<BookMetadata[]>> = [
      this.fetchOpenLibrarySearch(q, limit),
      this.fetchMetadataDevSearch(q),
    ];
    for (const candidate of queryCandidates(q).slice(1)) {
      tasks.push(this.fetchMetadataDevSearch(candidate.title, candidate.author));
    }
    const settled = await Promise.allSettled(tasks);
    const groups = settled
      .filter((item): item is PromiseFulfilledResult<BookMetadata[]> => item.status === 'fulfilled')
      .map((item) => item.value);
    if (!groups.length) {
      await firstError(settled);
    }
    const words = foldText(q).split(' ').filter(Boolean);
    const prefix = foldText(q);
    const score = (item: BookMetadata) => {
      const title = foldText(item.title);
      const author = foldText(item.author);
      const titleHits = words.filter((word) => title.includes(word)).length;
      const authorHits = words.filter((word) => author.includes(word)).length;
      return titleHits * 3 + authorHits + (title.startsWith(prefix) ? 5 : 0);
    };
    const seen = new Set<string>();
    const unique = mergeMetadataResults(...groups).filter((item) => {
      const key = `${foldText(item.title)}|${foldText(item.author)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return unique.sort((a, b) => score(b) - score(a)).slice(0, limit);
  },

  async fetchOpenLibrarySearch(query: string, limit = 10): Promise<BookMetadata[]> {
    const response = await fetchWithTimeout(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}`,
    );
    if (!response.ok) throw new Error(`Сервис поиска вернул ошибку ${response.status}.`);
    const parsed = searchResponseSchema.safeParse(await response.json());
    if (!parsed.success) return [];
    return parsed.data.docs.map(mapOpenLibraryDoc);
  },

  async fetchMetadataDevSearch(title: string, author?: string): Promise<BookMetadata[]> {
    const params = new URLSearchParams({ title });
    if (author) params.set('author', author);
    const response = await fetchWithTimeout(`https://api.metadata.dev/books?${params}`, 10000);
    if (!response.ok) throw new Error(`Сервис поиска вернул ошибку ${response.status}.`);
    const parsed = metadataDevSearchSchema.safeParse(await response.json());
    if (!parsed.success) return [];
    return parsed.data.books.map((book) => mapMetadataDevBook(book));
  },

  /** Downloads an external cover locally so it remains available offline. */
  async fetchCoverBlob(url: string): Promise<Blob | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) return null;
      const blob = await response.blob();
      if (!blob.type.startsWith('image/') || blob.size > 5 * 1024 * 1024) return null;
      reportExternalNetworkResult(true);
      return blob;
    } catch {
      reportExternalNetworkResult(false);
      return null;
    } finally {
      clearTimeout(timer);
    }
  },
};
