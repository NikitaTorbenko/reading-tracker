import type { EntityId, SoftDeletable, Timestamped } from '../../../shared/types/entity';

export interface JournalEntry extends Timestamped, SoftDeletable {
  id: EntityId;
  bookId: EntityId;
  overallRating: number | null;
  impressions: string;
  notes: string;
  pros: string[];
  cons: string[];
  favoriteScenes: string[];
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
  spoilerWarningNotes: boolean;
}

export type JournalEntryInput = Omit<
  JournalEntry,
  'id' | 'bookId' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

export interface JournalQuote extends Timestamped, SoftDeletable {
  id: EntityId;
  bookId: EntityId;
  entryId: EntityId | null;
  text: string;
  page?: number | null;
  isSpoiler: boolean;
  note?: string;
}

export type JournalQuoteInput = Omit<
  JournalQuote,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

export interface Character extends Timestamped, SoftDeletable {
  id: EntityId;
  bookId: EntityId;
  name: string;
  role?: string;
  rating: number | null;
  notes: string;
  isFavorite: boolean;
  imageBlob?: Blob | null;
}

export type CharacterInput = Omit<
  Character,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

export interface CharacterRelationship extends Timestamped, SoftDeletable {
  id: EntityId;
  bookId: EntityId;
  fromCharacterId: EntityId;
  toCharacterId: EntityId;
  label: string;
  description: string;
  isSpoiler: boolean;
}

export type CharacterRelationshipInput = Omit<
  CharacterRelationship,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;
