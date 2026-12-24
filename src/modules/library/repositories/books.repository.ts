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
    const existing = await db.books.get(id);
    if (!existing || existing.deletedAt) return;
    await db.books.put({
      ...existing,
      deletedAt: nowIso(),
      updatedAt: nowIso(),
    });
  },

  async clearAll(): Promise<void> {
    // Never physically erase user data; soft-delete active books instead.
    const ts = nowIso();
    const rows = (await db.books.toArray()).filter((row) => !row.deletedAt);
    if (rows.length === 0) return;
    await db.books.bulkPut(rows.map((row) => ({ ...row, deletedAt: ts, updatedAt: ts })));
  },
};
