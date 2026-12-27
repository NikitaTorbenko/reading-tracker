import { defineStore } from 'pinia';
import { collectionsRepository } from '../repositories/collections.repository';
import { collectionInputSchema, type Collection, type CollectionEntry } from '../types/collection';

interface CollectionsState {
  collections: Collection[];
  entries: CollectionEntry[];
  isLoading: boolean;
  error: string | null;
}

export const useCollectionsStore = defineStore('collections', {
  state: (): CollectionsState => ({
    collections: [],
    entries: [],
    isLoading: false,
    error: null,
  }),

  getters: {
    activeEntries(state): CollectionEntry[] {
      return state.entries.filter((entry) => !entry.deletedAt);
    },

    entryCountByCollection(): Record<string, number> {
      const counts: Record<string, number> = {};
      for (const entry of this.activeEntries) {
        counts[entry.collectionId] = (counts[entry.collectionId] ?? 0) + 1;
      }
      return counts;
    },

    collectionIdsForBook(): (bookId: string) => string[] {
      return (bookId: string) =>
        this.activeEntries.filter((entry) => entry.bookId === bookId).map((entry) => entry.collectionId);
    },
  },

  actions: {
    async load() {
      this.isLoading = true;
      this.error = null;
      try {
        const [collections, entries] = await Promise.all([
          collectionsRepository.list(),
          collectionsRepository.listEntries(),
        ]);
        this.collections = collections;
        this.entries = entries;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось загрузить коллекции.';
        console.error('[collections] load failed', error);
      } finally {
        this.isLoading = false;
      }
    },

    async create(input: unknown) {
      this.error = null;
      try {
        const parsed = collectionInputSchema.parse(input);
        const nextOrder = this.collections.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1;
        const collection = await collectionsRepository.create({
          ...parsed,
          sortOrder: nextOrder,
        });
        this.collections = [...this.collections, collection];
        return collection;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось создать коллекцию.';
        console.error('[collections] create failed', error);
        throw error;
      }
    },

    async update(id: string, patch: Partial<{ name: string; description: string; color: string }>) {
      this.error = null;
      try {
        const existing = this.collections.find((item) => item.id === id);
        if (!existing) return undefined;
        const parsed = collectionInputSchema.parse({ ...existing, ...patch });
        const updated = await collectionsRepository.update(id, parsed);
        if (updated) {
          this.collections = this.collections.map((item) => (item.id === id ? updated : item));
        }
        return updated;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось обновить коллекцию.';
        console.error('[collections] update failed', error);
        throw error;
      }
    },

    async remove(id: string) {
      this.error = null;
      try {
        await collectionsRepository.softDelete(id);
        this.collections = this.collections.filter((item) => item.id !== id);
        this.entries = this.entries.filter((entry) => entry.collectionId !== id);
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось удалить коллекцию.';
        console.error('[collections] remove failed', error);
        throw error;
      }
    },

    async addBook(collectionId: string, bookId: string) {
      this.error = null;
      try {
        const entry = await collectionsRepository.addBook(collectionId, bookId);
        this.entries = [...this.entries.filter((item) => item.id !== entry.id), entry];
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось добавить книгу в коллекцию.';
        console.error('[collections] addBook failed', error);
        throw error;
      }
    },

    async removeBook(collectionId: string, bookId: string) {
      this.error = null;
      try {
        await collectionsRepository.removeBook(collectionId, bookId);
        this.entries = this.entries.map((entry) =>
          entry.collectionId === collectionId && entry.bookId === bookId
            ? { ...entry, deletedAt: entry.deletedAt ?? new Date().toISOString() }
            : entry,
        );
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось убрать книгу из коллекции.';
        console.error('[collections] removeBook failed', error);
        throw error;
      }
    },
  },
});
