import { defineStore } from 'pinia';
import { calendarRepository } from '../repositories/calendar.repository';
import { journalRepository } from '../../reading-journal/repositories/journal.repository';
import { booksRepository } from '../../library/repositories/books.repository';
import type { CalendarEvent, ReadingDay } from '../types/calendar';
import type { JournalEntry } from '../../reading-journal/types/journal';

export const useCalendarStore = defineStore('calendar', {
  state: () => ({
    readingDays: [] as ReadingDay[],
    entries: [] as JournalEntry[],
    isLoading: false,
    isInitialized: false,
    error: null as string | null,
  }),

  getters: {
    eventsByDate(state): Record<string, CalendarEvent[]> {
      const map: Record<string, CalendarEvent[]> = {};
      const add = (event: CalendarEvent) => {
        if (!map[event.date]) map[event.date] = [];
        map[event.date].push(event);
      };

      for (const day of state.readingDays) {
        add({ date: day.date, bookId: day.bookId, kind: 'reading_day', readingDayId: day.id });
      }
      for (const entry of state.entries) {
        if (entry.startDate) add({ date: entry.startDate, bookId: entry.bookId, kind: 'started' });
        if (entry.endDate) add({ date: entry.endDate, bookId: entry.bookId, kind: 'finished' });
      }
      return map;
    },

    activeReadingDayCount(state): number {
      return state.readingDays.length;
    },
  },

  actions: {
    async load() {
      this.isLoading = true;
      this.error = null;
      try {
        const [readingDays, entries, books] = await Promise.all([
          calendarRepository.listReadingDays(),
          journalRepository.listEntries(),
          booksRepository.list(),
        ]);
        const activeBookIds = new Set(books.map((book) => book.id));
        // Soft-deleted books must not leave ghost events on the calendar or inflate achievements.
        this.readingDays = readingDays.filter((day) => activeBookIds.has(day.bookId));
        this.entries = entries.filter((entry) => activeBookIds.has(entry.bookId));
        this.isInitialized = true;
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось загрузить календарь чтения.';
        console.error('[calendar] load failed', error);
      } finally {
        this.isLoading = false;
      }
    },

    hasReadingDay(date: string, bookId: string): boolean {
      return this.readingDays.some((day) => day.date === date && day.bookId === bookId);
    },

    async toggleReadingDay(date: string, bookId: string) {
      try {
        const active = await calendarRepository.toggleReadingDay(date, bookId);
        await this.load();
        return active;
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось изменить день чтения.';
        console.error('[calendar] toggleReadingDay failed', error);
        return this.hasReadingDay(date, bookId);
      }
    },
  },
});
