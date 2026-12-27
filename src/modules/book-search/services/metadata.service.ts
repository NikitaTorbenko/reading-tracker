import { z } from 'zod';
import { isValidIsbn, normalizeIsbn } from '../utils/isbn';
import { reportExternalNetworkResult } from '../../../shared/composables/useNetworkStatus';

export interface BookMetadata {
  source: 'openlibrary';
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

function coverUrlFromId(id: number | undefined): string | undefined {
  return id ? `https://covers.openlibrary.org/b/id/${id}-M.jpg` : undefined;
}

function coverUrlFromIsbn(isbn: string): string {
  return `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg`;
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

/** Optional online lookup. Never blocks local library workflows. */
export const metadataService = {
  async fetchByIsbn(rawIsbn: string): Promise<BookMetadata | null> {
    const isbn = normalizeIsbn(rawIsbn);
    if (!isValidIsbn(isbn)) return null;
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
      coverUrl: data.covers?.[0]
        ? coverUrlFromId(data.covers[0])
        : coverUrlFromIsbn(isbn),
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
    const response = await fetchWithTimeout(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=${limit}`,
    );
    if (!response.ok) throw new Error(`Сервис поиска вернул ошибку ${response.status}.`);
    const parsed = searchResponseSchema.safeParse(await response.json());
    if (!parsed.success) return [];
    return parsed.data.docs.map((doc) => {
      const docIsbn = doc.isbn?.find((v) => isValidIsbn(v));
      return truncateMetadata({
        source: 'openlibrary' as const,
        title: doc.title,
        author: doc.author_name?.[0] ?? 'Неизвестный автор',
        isbn: docIsbn ? normalizeIsbn(docIsbn) : undefined,
        publisher: doc.publisher?.[0],
        year: doc.first_publish_year,
        pages: doc.number_of_pages_median,
        genres: (doc.subject ?? []).slice(0, 6),
        coverUrl: coverUrlFromId(doc.cover_i),
      });
    });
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
