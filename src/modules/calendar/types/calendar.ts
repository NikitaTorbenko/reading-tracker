import type { EntityId, SoftDeletable, Timestamped } from '../../../shared/types/entity';

/** Explicit reading activity for a book on a calendar day (YYYY-MM-DD). */
export interface ReadingDay extends Timestamped, SoftDeletable {
  id: EntityId;
  date: string;
  bookId: EntityId;
  note?: string;
}

export type CalendarEventKind = 'reading_day' | 'started' | 'finished';

export interface CalendarEvent {
  date: string;
  bookId: EntityId;
  kind: CalendarEventKind;
  readingDayId?: EntityId;
}
