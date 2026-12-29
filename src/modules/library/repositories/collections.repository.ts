import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import type { Collection, CollectionEntry, CollectionInput } from '../types/collection';

function nowIso(): string {
  return new Date().toISOString();
}

export const collectionsRepository = {
  async list(): Promise<Collection[]> {
    const rows = await db.collections.orderBy('sortOrder').toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async create(input: CollectionInput): Promise<Collection> {
    const ts = nowIso();
    const row: Collection = { ...input, id: createId(), createdAt: ts, updatedAt: ts, deletedAt: null };
    await db.collections.add(row);
    return row;
  },

  async update(id: string, patch: Partial<CollectionInput>): Promise<Collection | undefined> {
    const existing = await db.collections.get(id);
    if (!existing || existing.deletedAt) return undefined;
    const updated: Collection = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: nowIso(),
      deletedAt: existing.deletedAt ?? null,
    };
    await db.collections.put(updated);
    return updated;
  },

  async softDelete(id: string): Promise<void> {
    await db.transaction('rw', [db.collections, db.collectionEntries], async () => {
      const existing = await db.collections.get(id);
      if (!existing || existing.deletedAt) return;
      const ts = nowIso();
      await db.collections.put({ ...existing, deletedAt: ts, updatedAt: ts });
      const entries = await db.collectionEntries.where('collectionId').equals(id).toArray();
      await db.collectionEntries.bulkPut(
        entries.filter((entry) => !entry.deletedAt).map((entry) => ({ ...entry, deletedAt: ts, updatedAt: ts })),
      );
    });
  },

  async listEntries(): Promise<CollectionEntry[]> {
    const rows = await db.collectionEntries.toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async addBook(collectionId: string, bookId: string): Promise<CollectionEntry> {
    return db.transaction('rw', [db.collectionEntries, db.collections, db.books], async () => {
      const collection = await db.collections.get(collectionId);
      const book = await db.books.get(bookId);
      if (!collection || collection.deletedAt) throw new Error('Коллекция не найдена.');
      if (!book || book.deletedAt) throw new Error('Книга не найдена в библиотеке.');

      const existing = await db.collectionEntries
        .where('[collectionId+bookId]')
        .equals([collectionId, bookId])
        .first();
      const ts = nowIso();
      if (existing) {
        // Revive soft-deleted link with its stable ID; unique index stays intact.
        const revived: CollectionEntry = { ...existing, deletedAt: null, updatedAt: ts };
        await db.collectionEntries.put(revived);
        return revived;
      }
      // Include soft-deleted rows so sortOrder stays monotonic and never collides on revival.
      const existingEntries = await db.collectionEntries
        .where('collectionId')
        .equals(collectionId)
        .toArray();
      const maxOrder = existingEntries.reduce((max, entry) => Math.max(max, entry.sortOrder), -1);
      const row: CollectionEntry = {
        id: createId(),
        collectionId,
        bookId,
        sortOrder: maxOrder + 1,
        createdAt: ts,
        updatedAt: ts,
        deletedAt: null,
      };
      await db.collectionEntries.add(row);
      return row;
    });
  },

  async removeBook(collectionId: string, bookId: string): Promise<void> {
    const existing = await db.collectionEntries
      .where('[collectionId+bookId]')
      .equals([collectionId, bookId])
      .first();
    if (!existing || existing.deletedAt) return;
    const ts = nowIso();
    await db.collectionEntries.put({ ...existing, deletedAt: ts, updatedAt: ts });
  },
};
