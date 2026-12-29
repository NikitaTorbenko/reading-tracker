import type { EntityId, SoftDeletable, Timestamped } from '../../../shared/types/entity';

export const BOOK_STATUSES = [
  'want_to_read',
  'reading',
  'read',
  'on_hold',
  'dropped',
] as const;

export type BookStatus = (typeof BOOK_STATUSES)[number];

export const BOOK_STATUS_LABELS: Record<BookStatus, string> = {
  want_to_read: 'Хочу прочитать',
  reading: 'Читаю',
  read: 'Прочитано',
  on_hold: 'Отложено',
  dropped: 'Брошено',
};

export interface Book extends Timestamped, SoftDeletable {
  id: EntityId;
  title: string;
  author: string;
  status: BookStatus;
  coverBlob?: Blob | null;
  coverDataUrl?: string | null; // legacy/optional fallback; prefer coverBlob
  isbn?: string;
  publisher?: string;
  year?: number | null;
  pages?: number | null;
  genres: string[];
  tags: string[];
  series?: string;
  favorite: boolean;
  notes?: string;
}

export type BookInput = Omit<Book, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>;
