import { defineStore } from 'pinia';
import { tierListRepository } from '../repositories/tier-list.repository';
import type { TierEntry, TierList, TierRank } from '../types/tier-list';

async function withError<T>(
  setError: (message: string | null) => void,
  action: () => Promise<T>,
): Promise<T | undefined> {
  try {
    return await action();
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Не удалось сохранить изменения.');
    console.error('[tier-list] action failed', error);
    return undefined;
  }
}

export const useTierListStore = defineStore('tierLists', {
  state: () => ({
    lists: [] as TierList[],
    ranksByList: {} as Record<string, TierRank[]>,
    entriesByList: {} as Record<string, TierEntry[]>,
    activeListId: null as string | null,
    isLoading: false,
    error: null as string | null,
  }),

  getters: {
    activeList(state): TierList | null {
      return state.lists.find((l) => l.id === state.activeListId) ?? null;
    },
    activeRanks(state): TierRank[] {
      return state.activeListId ? (state.ranksByList[state.activeListId] ?? []) : [];
    },
    activeEntries(state): TierEntry[] {
      return state.activeListId ? (state.entriesByList[state.activeListId] ?? []) : [];
    },
  },

  actions: {
    async load() {
      this.isLoading = true;
      this.error = null;
      try {
        this.lists = await tierListRepository.listLists();
        if (this.activeListId && !this.lists.some((l) => l.id === this.activeListId)) {
          this.activeListId = this.lists[0]?.id ?? null;
        }
        if (!this.activeListId) this.activeListId = this.lists[0]?.id ?? null;
        await Promise.all(
          this.lists.map(async (list) => {
            this.ranksByList[list.id] = await tierListRepository.listRanks(list.id);
            this.entriesByList[list.id] = await tierListRepository.listEntries(list.id);
          }),
        );
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось загрузить тир-листы.';
        console.error('[tier-list] load failed', error);
      } finally {
        this.isLoading = false;
      }
    },

    async loadList(listId: string) {
      const [ranks, entries] = await Promise.all([
        tierListRepository.listRanks(listId),
        tierListRepository.listEntries(listId),
      ]);
      this.ranksByList[listId] = ranks;
      this.entriesByList[listId] = entries;
    },

    selectList(id: string | null) {
      this.activeListId = id;
    },

    async createList(name: string, description?: string) {
      return withError((message) => { this.error = message; }, async () => {
        const list = await tierListRepository.createList(name, description);
        const defaultRanks = ['S', 'A', 'B', 'C', 'D'];
        const colors = ['#c56a6a', '#d79b6a', '#d9c37a', '#8fb08c', '#8fa7c2'];
        for (let i = 0; i < defaultRanks.length; i += 1) {
          await tierListRepository.addRank(list.id, defaultRanks[i], colors[i]);
        }
        await this.load();
        this.activeListId = list.id;
        return list;
      });
    },

    async renameList(id: string, name: string, description?: string) {
      await withError((message) => { this.error = message; }, async () => {
        await tierListRepository.updateList(id, { name, description });
        await this.load();
      });
    },

    async removeList(id: string) {
      await withError((message) => { this.error = message; }, async () => {
        await tierListRepository.softDeleteList(id);
        if (this.activeListId === id) this.activeListId = null;
        await this.load();
      });
    },

    async addRank(label: string, color: string) {
      const listId = this.activeListId;
      if (!listId) return;
      await withError((message) => { this.error = message; }, async () => {
        await tierListRepository.addRank(listId, label, color);
        await this.loadList(listId);
      });
    },

    async updateRank(id: string, patch: Partial<Pick<TierRank, 'label' | 'color'>>) {
      const listId = this.activeListId;
      if (!listId) return;
      await withError((message) => { this.error = message; }, async () => {
        await tierListRepository.updateRank(id, patch);
        await this.loadList(listId);
      });
    },

    async removeRank(id: string) {
      const listId = this.activeListId;
      if (!listId) return;
      await withError((message) => { this.error = message; }, async () => {
        await tierListRepository.softDeleteRank(id);
        await this.loadList(listId);
      });
    },

    async assignBook(rankId: string, bookId: string) {
      const listId = this.activeListId;
      if (!listId) return;
      await withError((message) => { this.error = message; }, async () => {
        await tierListRepository.assignBook(listId, rankId, bookId);
        await this.loadList(listId);
      });
    },

    async removeEntry(id: string) {
      const listId = this.activeListId;
      if (!listId) return;
      await withError((message) => { this.error = message; }, async () => {
        await tierListRepository.removeEntry(id);
        await this.loadList(listId);
      });
    },

    async moveEntry(id: string, direction: -1 | 1) {
      const listId = this.activeListId;
      if (!listId) return;
      await withError((message) => { this.error = message; }, async () => {
        const entries = [...(this.entriesByList[listId] ?? [])].sort(
          (a, b) => a.sortOrder - b.sortOrder,
        );
        const index = entries.findIndex((e) => e.id === id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= entries.length) return;
        [entries[index], entries[target]] = [entries[target], entries[index]];
        for (let i = 0; i < entries.length; i += 1) {
          await tierListRepository.reorderEntry(entries[i].id, i);
        }
        await this.loadList(listId);
      });
    },
  },
});
