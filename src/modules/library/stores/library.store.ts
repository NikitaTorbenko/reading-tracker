import { defineStore } from 'pinia';
import { bookInputSchema } from '../schemas/book.schema';
import { booksRepository } from '../repositories/books.repository';
import type { Book, BookInput, BookStatus } from '../types/book';

interface LibraryState {
  books: Book[];
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;
  searchQuery: string;
  statusFilter: 'all' | BookStatus;
  favoritesOnly: boolean;
}

function normalize(text: string): string {
  return text.trim().toLowerCase();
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
  }),

  getters: {
    filteredBooks(state): Book[] {
      const query = normalize(state.searchQuery);

      return state.books.filter((book) => {
        if (state.statusFilter !== 'all' && book.status !== state.statusFilter) {
          return false;
        }
        if (state.favoritesOnly && !book.favorite) {
          return false;
        }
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
  },
});
