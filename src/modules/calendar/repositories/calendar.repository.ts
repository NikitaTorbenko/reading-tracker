import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import type { ReadingDay } from '../types/calendar';

function nowIso(): string {
  return new Date().toISOString();
}

export const calendarRepository = {
  async listReadingDays(): Promise<ReadingDay[]> {
    const rows = await db.readingDays.orderBy('date').toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async findReadingDay(date: string, bookId: string): Promise<ReadingDay | undefined> {
    const row = await db.readingDays.where('[date+bookId]').equals([date, bookId]).first();
    return row && !row.deletedAt ? row : undefined;
  },

  async addReadingDay(date: string, bookId: string, note?: string): Promise<ReadingDay> {
    const ts = nowIso();
    const previous = await db.readingDays.where('[date+bookId]').equals([date, bookId]).first();
    if (previous) {
      // Reuse the stable ID for a soft-deleted day so the unique [date+bookId] index never conflicts.
      const restored: ReadingDay = {
        ...previous,
        note: note ?? previous.note,
        updatedAt: ts,
        deletedAt: null,
      };
      await db.readingDays.put(restored);
      return restored;
    }
    const row: ReadingDay = {
      id: createId(),
      date,
      bookId,
      note,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.readingDays.add(row);
    return row;
  },

  async softDeleteReadingDay(id: string): Promise<void> {
    const existing = await db.readingDays.get(id);
    if (!existing || existing.deletedAt) return;
    const ts = nowIso();
    await db.readingDays.put({ ...existing, deletedAt: ts, updatedAt: ts });
  },

  async toggleReadingDay(date: string, bookId: string): Promise<boolean> {
    const existing = await this.findReadingDay(date, bookId);
    if (existing) {
      await this.softDeleteReadingDay(existing.id);
      return false;
    }
    await this.addReadingDay(date, bookId);
    return true;
  },
};
