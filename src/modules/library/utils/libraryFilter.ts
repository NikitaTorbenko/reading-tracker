import type { Book, BookStatus } from '../types/book';

export const LIBRARY_SORT_KEYS = [
  'updated_desc',
  'created_desc',
  'title_asc',
  'author_asc',
  'year_desc',
  'year_asc',
] as const;

export type LibrarySortKey = (typeof LIBRARY_SORT_KEYS)[number];

export const LIBRARY_SORT_LABELS: Record<LibrarySortKey, string> = {
  updated_desc: 'Сначала обновлённые',
  created_desc: 'Сначала добавленные',
  title_asc: 'По названию (А–Я)',
  author_asc: 'По автору (А–Я)',
  year_desc: 'Сначала новые по году',
  year_asc: 'Сначала старые по году',
};

export interface LibraryFilters {
  query: string;
  status: 'all' | BookStatus;
  favoritesOnly: boolean;
  genre: string;
  tag: string;
  series: string;
  publisher: string;
  /** When set, only books belonging to this collection are returned. */
  collectionBookIds?: Set<string> | null;
  sort: LibrarySortKey;
}

export function facetOptions(books: Book[], field: 'genres' | 'tags'): string[] {
  const values = new Set<string>();
  for (const book of books) {
    for (const value of book[field]) if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, 'ru'));
}

export function singleFacetOptions(
  books: Book[],
  field: 'series' | 'publisher',
): string[] {
  const values = new Set<string>();
  for (const book of books) {
    const value = book[field]?.trim();
    if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, 'ru'));
}

/** Pure search, faceted filtering and sorting for the library view. */
export function filterAndSortBooks(books: Book[], filters: LibraryFilters): Book[] {
  const query = filters.query.trim().toLowerCase();
  const result = books.filter((book) => {
    if (filters.status !== 'all' && book.status !== filters.status) return false;
    if (filters.favoritesOnly && !book.favorite) return false;
    if (filters.genre && !book.genres.includes(filters.genre)) return false;
    if (filters.tag && !book.tags.includes(filters.tag)) return false;
    if (filters.series && book.series !== filters.series) return false;
    if (filters.publisher && book.publisher !== filters.publisher) return false;
    if (filters.collectionBookIds && !filters.collectionBookIds.has(book.id)) return false;
    if (!query) return true;

    const haystack = [
      book.title,
      book.author,
      book.series ?? '',
      book.publisher ?? '',
      book.isbn ?? '',
      ...book.genres,
      ...book.tags,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });

  const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  return result.sort((a, b) => {
    switch (filters.sort) {
      case 'title_asc':
        return collator.compare(a.title, b.title) || b.updatedAt.localeCompare(a.updatedAt);
      case 'author_asc':
        return (
          collator.compare(a.author, b.author) ||
          collator.compare(a.title, b.title) ||
          b.updatedAt.localeCompare(a.updatedAt)
        );
      case 'year_desc':
        return (b.year ?? -Infinity) - (a.year ?? -Infinity) || collator.compare(a.title, b.title);
      case 'year_asc':
        return (a.year ?? Infinity) - (b.year ?? Infinity) || collator.compare(a.title, b.title);
      case 'created_desc':
        return b.createdAt.localeCompare(a.createdAt) || collator.compare(a.title, b.title);
      case 'updated_desc':
      default:
        return b.updatedAt.localeCompare(a.updatedAt) || collator.compare(a.title, b.title);
    }
  });
}
