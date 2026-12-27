import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import type { Book, BookInput } from '../types/book';

function nowIso(): string {
  return new Date().toISOString();
}

export const booksRepository = {
  async list(): Promise<Book[]> {
    const books = await db.books.orderBy('updatedAt').reverse().toArray();
    return books.filter((book) => !book.deletedAt);
  },

  async getById(id: string): Promise<Book | undefined> {
    const book = await db.books.get(id);
    if (!book || book.deletedAt) return undefined;
    return book;
  },

  async create(input: BookInput): Promise<Book> {
    const timestamp = nowIso();
    const book: Book = {
      ...input,
      id: createId(),
      createdAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null,
    };

    await db.books.add(book);
    return book;
  },

  async update(id: string, patch: Partial<BookInput>): Promise<Book | undefined> {
    const existing = await db.books.get(id);
    if (!existing || existing.deletedAt) return undefined;

    const updated: Book = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: nowIso(),
      deletedAt: existing.deletedAt ?? null,
    };

    await db.books.put(updated);
    return updated;
  },

  async softDelete(id: string): Promise<void> {
    await db.transaction('rw', [db.books, db.collectionEntries], async () => {
      const existing = await db.books.get(id);
      if (!existing || existing.deletedAt) return;
      const ts = nowIso();
      await db.books.put({
        ...existing,
        deletedAt: ts,
        updatedAt: ts,
      });
      const entries = await db.collectionEntries.where('bookId').equals(id).toArray();
      await db.collectionEntries.bulkPut(
        entries
          .filter((entry) => !entry.deletedAt)
          .map((entry) => ({ ...entry, deletedAt: ts, updatedAt: ts })),
      );
    });
  },

  async clearAll(): Promise<void> {
    // Never physically erase user data; soft-delete active books and their links instead.
    const ts = nowIso();
    await db.transaction('rw', [db.books, db.collectionEntries], async () => {
      const rows = (await db.books.toArray()).filter((row) => !row.deletedAt);
      if (rows.length === 0) return;
      await db.books.bulkPut(rows.map((row) => ({ ...row, deletedAt: ts, updatedAt: ts })));
      const entries = (await db.collectionEntries.toArray()).filter((entry) => !entry.deletedAt);
      await db.collectionEntries.bulkPut(
        entries.map((entry) => ({ ...entry, deletedAt: ts, updatedAt: ts })),
      );
    });
  },
};
