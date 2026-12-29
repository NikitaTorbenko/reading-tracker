import { defineStore } from 'pinia';
import { bookInputSchema } from '../schemas/book.schema';
import { booksRepository } from '../repositories/books.repository';
import { useCollectionsStore } from './collections.store';
import type { Book, BookInput, BookStatus } from '../types/book';
import {
  facetOptions,
  filterAndSortBooks,
  singleFacetOptions,
  type LibrarySortKey,
} from '../utils/libraryFilter';

interface LibraryState {
  books: Book[];
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;
  searchQuery: string;
  statusFilter: 'all' | BookStatus;
  favoritesOnly: boolean;
  genreFilter: string;
  tagFilter: string;
  seriesFilter: string;
  publisherFilter: string;
  collectionFilter: string;
  sortBy: LibrarySortKey;
}

export const useLibraryStore = defineStore('library', {
  state: (): LibraryState => ({
    books: [],
    isLoading: false,
    isInitialized: false,
    error: null,
    searchQuery: '',
    statusFilter: 'all',
    favoritesOnly: false,
    genreFilter: '',
    tagFilter: '',
    seriesFilter: '',
    publisherFilter: '',
    collectionFilter: '',
    sortBy: 'updated_desc',
  }),

  getters: {
    filteredBooks(state): Book[] {
      const collections = useCollectionsStore();
      const collectionBookIds = state.collectionFilter
        ? new Set(
            collections.activeEntries
              .filter((entry) => entry.collectionId === state.collectionFilter)
              .map((entry) => entry.bookId),
          )
        : null;
      return filterAndSortBooks(state.books, {
        query: state.searchQuery,
        status: state.statusFilter,
        favoritesOnly: state.favoritesOnly,
        genre: state.genreFilter,
        tag: state.tagFilter,
        series: state.seriesFilter,
        publisher: state.publisherFilter,
        collectionBookIds,
        sort: state.sortBy,
      });
    },

    genreOptions(state): string[] {
      return facetOptions(state.books, 'genres');
    },

    tagOptions(state): string[] {
      return facetOptions(state.books, 'tags');
    },

    seriesOptions(state): string[] {
      return singleFacetOptions(state.books, 'series');
    },

    publisherOptions(state): string[] {
      return singleFacetOptions(state.books, 'publisher');
    },

    hasActiveFilters(state): boolean {
      return Boolean(
        state.searchQuery.trim() ||
          state.statusFilter !== 'all' ||
          state.favoritesOnly ||
          state.genreFilter ||
          state.tagFilter ||
          state.seriesFilter ||
          state.publisherFilter ||
          state.collectionFilter,
      );
    },

    counts(state): Record<'all' | BookStatus, number> {
      const counts = {
        all: state.books.length,
        want_to_read: 0,
        reading: 0,
        read: 0,
        on_hold: 0,
        dropped: 0,
      };

      for (const book of state.books) {
        counts[book.status] += 1;
      }

      return counts;
    },

    recentlyUpdated(state): Book[] {
      return [...state.books]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 6);
    },

    getBookById(state) {
      return (id: string): Book | undefined => state.books.find((book) => book.id === id);
    },
  },

  actions: {
    async load() {
      this.isLoading = true;
      this.error = null;
      try {
        this.books = await booksRepository.list();
        this.isInitialized = true;
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось загрузить библиотеку.';
        console.error('[library] load failed', error);
      } finally {
        this.isLoading = false;
      }
    },

    async addBook(input: BookInput) {
      this.error = null;
      try {
        const parsed = bookInputSchema.parse(input);
        const book = await booksRepository.create(parsed);
        this.books = [book, ...this.books];
        return book;
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось добавить книгу.';
        console.error('[library] addBook failed', error);
        throw error;
      }
    },

    async updateBook(id: string, patch: Partial<BookInput>) {
      this.error = null;
      try {
        const current = this.getBookById(id);
        const parsed = current
          ? bookInputSchema.parse({ ...current, ...patch })
          : bookInputSchema.partial().parse(patch);
        const updated = await booksRepository.update(id, parsed);
        if (!updated) return undefined;
        this.books = this.books.map((book) => (book.id === id ? updated : book));
        return updated;
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось обновить книгу.';
        console.error('[library] updateBook failed', error);
        throw error;
      }
    },

    async removeBook(id: string) {
      this.error = null;
      try {
        await booksRepository.softDelete(id);
        this.books = this.books.filter((book) => book.id !== id);
        const collections = useCollectionsStore();
        const ts = new Date().toISOString();
        collections.entries = collections.entries.map((entry) =>
          entry.bookId === id && !entry.deletedAt
            ? { ...entry, deletedAt: ts, updatedAt: ts }
            : entry,
        );
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось удалить книгу.';
        console.error('[library] removeBook failed', error);
        throw error;
      }
    },

    setSearchQuery(value: string) {
      this.searchQuery = value;
    },

    setStatusFilter(value: 'all' | BookStatus) {
      this.statusFilter = value;
    },

    toggleFavoritesOnly() {
      this.favoritesOnly = !this.favoritesOnly;
    },

    setGenreFilter(value: string) {
      this.genreFilter = value;
    },

    setTagFilter(value: string) {
      this.tagFilter = value;
    },

    setSeriesFilter(value: string) {
      this.seriesFilter = value;
    },

    setPublisherFilter(value: string) {
      this.publisherFilter = value;
    },

    setCollectionFilter(value: string) {
      this.collectionFilter = value;
    },

    setSortBy(value: LibrarySortKey) {
      this.sortBy = value;
    },

    resetFilters() {
      this.searchQuery = '';
      this.statusFilter = 'all';
      this.favoritesOnly = false;
      this.genreFilter = '';
      this.tagFilter = '';
      this.seriesFilter = '';
      this.publisherFilter = '';
      this.collectionFilter = '';
    },
  },
});
