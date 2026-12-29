import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import type { TierEntry, TierList, TierRank } from '../types/tier-list';

function nowIso(): string {
  return new Date().toISOString();
}

/** Monotonic sortOrder avoids collisions with soft-deleted rows that keep their old values. */
function nextSortOrder(rows: Array<{ sortOrder: number }>): number {
  return rows.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1;
}

export const tierListRepository = {
  async listLists(): Promise<TierList[]> {
    return (await db.tierLists.orderBy('sortOrder').toArray()).filter((r) => !r.deletedAt);
  },

  async createList(name: string, description?: string): Promise<TierList> {
    const ts = nowIso();
    const existing = await db.tierLists.toArray();
    const row: TierList = {
      id: createId(),
      name,
      description,
      sortOrder: nextSortOrder(existing),
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.tierLists.add(row);
    return row;
  },

  async updateList(id: string, patch: Partial<Pick<TierList, 'name' | 'description'>>) {
    const existing = await db.tierLists.get(id);
    if (!existing || existing.deletedAt) return undefined;
    const updated: TierList = { ...existing, ...patch, updatedAt: nowIso() };
    await db.tierLists.put(updated);
    return updated;
  },

  async softDeleteList(id: string): Promise<void> {
    const ts = nowIso();
    await db.transaction('rw', [db.tierLists, db.tierRanks, db.tierEntries], async () => {
      const list = await db.tierLists.get(id);
      if (!list || list.deletedAt) return;
      await db.tierLists.put({ ...list, deletedAt: ts, updatedAt: ts });
      const [ranks, entries] = await Promise.all([
        db.tierRanks.where('tierListId').equals(id).toArray(),
        db.tierEntries.where('tierListId').equals(id).toArray(),
      ]);
      for (const rank of ranks) if (!rank.deletedAt) await db.tierRanks.put({ ...rank, deletedAt: ts, updatedAt: ts });
      for (const entry of entries) if (!entry.deletedAt) await db.tierEntries.put({ ...entry, deletedAt: ts, updatedAt: ts });
    });
  },

  async listRanks(tierListId: string): Promise<TierRank[]> {
    return (await db.tierRanks.where('tierListId').equals(tierListId).toArray())
      .filter((r) => !r.deletedAt)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  },

  async addRank(tierListId: string, label: string, color: string): Promise<TierRank> {
    const ts = nowIso();
    const ranks = await db.tierRanks.where('tierListId').equals(tierListId).toArray();
    const row: TierRank = {
      id: createId(),
      tierListId,
      label,
      color,
      sortOrder: nextSortOrder(ranks),
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.tierRanks.add(row);
    return row;
  },

  async updateRank(id: string, patch: Partial<Pick<TierRank, 'label' | 'color' | 'sortOrder'>>) {
    const existing = await db.tierRanks.get(id);
    if (!existing || existing.deletedAt) return undefined;
    const updated: TierRank = { ...existing, ...patch, updatedAt: nowIso() };
    await db.tierRanks.put(updated);
    return updated;
  },

  async softDeleteRank(id: string): Promise<void> {
    const ts = nowIso();
    await db.transaction('rw', [db.tierRanks, db.tierEntries], async () => {
      const rank = await db.tierRanks.get(id);
      if (!rank || rank.deletedAt) return;
      await db.tierRanks.put({ ...rank, deletedAt: ts, updatedAt: ts });
      const entries = await db.tierEntries.where('rankId').equals(id).toArray();
      for (const entry of entries) if (!entry.deletedAt) await db.tierEntries.put({ ...entry, deletedAt: ts, updatedAt: ts });
    });
  },

  async listEntries(tierListId: string): Promise<TierEntry[]> {
    return (await db.tierEntries.where('tierListId').equals(tierListId).toArray())
      .filter((r) => !r.deletedAt)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  },

  /** One book per tier list; calling again moves it to another rank. */
  async assignBook(tierListId: string, rankId: string, bookId: string): Promise<TierEntry> {
    return db.transaction('rw', [db.tierLists, db.tierRanks, db.tierEntries], async () => {
      const [list, rank] = await Promise.all([
        db.tierLists.get(tierListId),
        db.tierRanks.get(rankId),
      ]);
      if (!list || list.deletedAt) throw new Error('Тир-лист не найден или удалён.');
      if (!rank || rank.deletedAt || rank.tierListId !== tierListId) {
        throw new Error('Уровень не найден, удалён или не принадлежит этому тир-листу.');
      }
      const existing = await db.tierEntries
        .where('[tierListId+bookId]')
        .equals([tierListId, bookId])
        .first();
      const ts = nowIso();
      if (existing) {
        if (existing.rankId === rankId && !existing.deletedAt) return existing;
        const updated: TierEntry = {
          ...existing,
          rankId,
          deletedAt: null,
          updatedAt: ts,
        };
        await db.tierEntries.put(updated);
        return updated;
      }
      const entries = await db.tierEntries.where('tierListId').equals(tierListId).toArray();
      const row: TierEntry = {
        id: createId(),
        tierListId,
        rankId,
        bookId,
        sortOrder: nextSortOrder(entries),
        createdAt: ts,
        updatedAt: ts,
        deletedAt: null,
      };
      await db.tierEntries.add(row);
      return row;
    });
  },

  async removeEntry(id: string): Promise<void> {
    const existing = await db.tierEntries.get(id);
    if (!existing || existing.deletedAt) return;
    const ts = nowIso();
    await db.tierEntries.put({ ...existing, deletedAt: ts, updatedAt: ts });
  },

  async reorderEntry(id: string, sortOrder: number): Promise<void> {
    const existing = await db.tierEntries.get(id);
    if (!existing || existing.deletedAt) return;
    await db.tierEntries.put({ ...existing, sortOrder, updatedAt: nowIso() });
  },
};
