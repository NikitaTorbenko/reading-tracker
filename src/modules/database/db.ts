import Dexie, { type Table } from 'dexie';
import type { Book } from '../library/types/book';
import type { Collection, CollectionEntry } from '../library/types/collection';
import type { RatingCriterion, RatingPreset, BookCriterionRating } from '../rating-system/types/rating';
import type {
  JournalEntry,
  JournalQuote,
  Character,
  CharacterRelationship,
} from '../reading-journal/types/journal';
import type {
  Room,
  Shelf,
  ShelfItem,
  Placement,
  RoomTemplate,
} from '../bookshelf/types/bookshelf';
import type { ReadingDay } from '../calendar/types/calendar';
import type { TierList, TierRank, TierEntry } from '../tier-list/types/tier-list';
import type { AppearanceMedia, AppearancePreset } from '../customization/types/customization';
import type {
  RecommendationFeedback,
  PreferenceSnapshot,
} from '../discovery/types/discovery';

export interface AppMeta {
  key: string;
  value: string;
}

export class ReadingTrackerDB extends Dexie {
  books!: Table<Book, string>;
  collections!: Table<Collection, string>;
  collectionEntries!: Table<CollectionEntry, string>;
  meta!: Table<AppMeta, string>;
  ratingCriteria!: Table<RatingCriterion, string>;
  ratingPresets!: Table<RatingPreset, string>;
  criterionRatings!: Table<BookCriterionRating, string>;
  journalEntries!: Table<JournalEntry, string>;
  journalQuotes!: Table<JournalQuote, string>;
  characters!: Table<Character, string>;
  characterRelationships!: Table<CharacterRelationship, string>;
  rooms!: Table<Room, string>;
  shelves!: Table<Shelf, string>;
  shelfItems!: Table<ShelfItem, string>;
  placements!: Table<Placement, string>;
  roomTemplates!: Table<RoomTemplate, string>;
  readingDays!: Table<ReadingDay, string>;
  tierLists!: Table<TierList, string>;
  tierRanks!: Table<TierRank, string>;
  tierEntries!: Table<TierEntry, string>;
  appearancePresets!: Table<AppearancePreset, string>;
  appearanceMedia!: Table<AppearanceMedia, string>;
  recommendationFeedback!: Table<RecommendationFeedback, string>;
  preferenceSnapshots!: Table<PreferenceSnapshot, string>;
  aiCache!: Table<{ id: string; payload: string; createdAt: string; expiresAt: string }, string>;

  constructor() {
    super('reading-tracker');

    // Version 1: initial schema (books, meta).
    this.version(1).stores({
      books:
        'id, title, author, status, favorite, series, createdAt, updatedAt, deletedAt, *genres, *tags',
      meta: 'key',
    });

    // Version 2: additive schema for ratings, journal, characters.
    // Idempotent and non-destructive: existing books/meta rows are untouched.
    this.version(2)
      .stores({
        books:
          'id, title, author, status, favorite, series, createdAt, updatedAt, deletedAt, *genres, *tags',
        meta: 'key',
        ratingCriteria: 'id, name, sortOrder, updatedAt, deletedAt',
        ratingPresets: 'id, name, genre, updatedAt, deletedAt',
        criterionRatings: 'id, bookId, criterionId, &[bookId+criterionId], updatedAt',
        journalEntries: 'id, &bookId, startDate, endDate, updatedAt, deletedAt',
        journalQuotes: 'id, bookId, entryId, isSpoiler, createdAt, updatedAt, deletedAt',
        characters: 'id, bookId, name, isFavorite, updatedAt, deletedAt',
        characterRelationships: 'id, bookId, fromCharacterId, toCharacterId, updatedAt, deletedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('meta').put({ key: 'schemaVersion', value: '2' });
      });

    // Version 3: additive schema for book rooms / shelves editor.
    // Idempotent and non-destructive: only new object stores are added.
    this.version(3)
      .stores({
        books:
          'id, title, author, status, favorite, series, createdAt, updatedAt, deletedAt, *genres, *tags',
        meta: 'key',
        ratingCriteria: 'id, name, sortOrder, updatedAt, deletedAt',
        ratingPresets: 'id, name, genre, updatedAt, deletedAt',
        criterionRatings: 'id, bookId, criterionId, &[bookId+criterionId], updatedAt',
        journalEntries: 'id, &bookId, startDate, endDate, updatedAt, deletedAt',
        journalQuotes: 'id, bookId, entryId, isSpoiler, createdAt, updatedAt, deletedAt',
        characters: 'id, bookId, name, isFavorite, updatedAt, deletedAt',
        characterRelationships: 'id, bookId, fromCharacterId, toCharacterId, updatedAt, deletedAt',
        rooms: 'id, name, sortOrder, updatedAt, deletedAt',
        shelves: 'id, roomId, name, x, y, width, height, sortOrder, updatedAt, deletedAt',
        shelfItems: 'id, roomId, shelfId, kind, x, y, zIndex, updatedAt, deletedAt',
        placements: 'id, roomId, shelfId, bookId, position, zIndex, updatedAt, deletedAt',
        roomTemplates: 'id, name, createdAt, updatedAt, deletedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('meta').put({ key: 'schemaVersion', value: '3' });
      });

    // Version 4: additive schema for reading days, tier lists, ranks and entries.
    // Idempotent and non-destructive: no existing stores or rows are modified.
    this.version(4)
      .stores({
        books:
          'id, title, author, status, favorite, series, createdAt, updatedAt, deletedAt, *genres, *tags',
        meta: 'key',
        ratingCriteria: 'id, name, sortOrder, updatedAt, deletedAt',
        ratingPresets: 'id, name, genre, updatedAt, deletedAt',
        criterionRatings: 'id, bookId, criterionId, &[bookId+criterionId], updatedAt',
        journalEntries: 'id, &bookId, startDate, endDate, updatedAt, deletedAt',
        journalQuotes: 'id, bookId, entryId, isSpoiler, createdAt, updatedAt, deletedAt',
        characters: 'id, bookId, name, isFavorite, updatedAt, deletedAt',
        characterRelationships: 'id, bookId, fromCharacterId, toCharacterId, updatedAt, deletedAt',
        rooms: 'id, name, sortOrder, updatedAt, deletedAt',
        shelves: 'id, roomId, name, x, y, width, height, sortOrder, updatedAt, deletedAt',
        shelfItems: 'id, roomId, shelfId, kind, x, y, zIndex, updatedAt, deletedAt',
        placements:
          'id, roomId, shelfId, bookId, position, x, y, zIndex, updatedAt, deletedAt',
        roomTemplates: 'id, name, createdAt, updatedAt, deletedAt',
        readingDays: 'id, date, bookId, &[date+bookId], updatedAt, deletedAt',
        tierLists: 'id, name, sortOrder, updatedAt, deletedAt',
        tierRanks: 'id, tierListId, sortOrder, updatedAt, deletedAt',
        tierEntries:
          'id, tierListId, rankId, bookId, &[tierListId+bookId], sortOrder, updatedAt, deletedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('meta').put({ key: 'schemaVersion', value: '4' });
      });

    // Version 5: additive schema for user appearance presets and appearance config in meta.
    // Idempotent and non-destructive: existing stores and rows are untouched.
    this.version(5)
      .stores({
        books:
          'id, title, author, status, favorite, series, createdAt, updatedAt, deletedAt, *genres, *tags',
        meta: 'key',
        ratingCriteria: 'id, name, sortOrder, updatedAt, deletedAt',
        ratingPresets: 'id, name, genre, updatedAt, deletedAt',
        criterionRatings: 'id, bookId, criterionId, &[bookId+criterionId], updatedAt',
        journalEntries: 'id, &bookId, startDate, endDate, updatedAt, deletedAt',
        journalQuotes: 'id, bookId, entryId, isSpoiler, createdAt, updatedAt, deletedAt',
        characters: 'id, bookId, name, isFavorite, updatedAt, deletedAt',
        characterRelationships: 'id, bookId, fromCharacterId, toCharacterId, updatedAt, deletedAt',
        rooms: 'id, name, sortOrder, updatedAt, deletedAt',
        shelves: 'id, roomId, name, x, y, width, height, sortOrder, updatedAt, deletedAt',
        shelfItems: 'id, roomId, shelfId, kind, x, y, zIndex, updatedAt, deletedAt',
        placements:
          'id, roomId, shelfId, bookId, position, x, y, zIndex, updatedAt, deletedAt',
        roomTemplates: 'id, name, createdAt, updatedAt, deletedAt',
        readingDays: 'id, date, bookId, &[date+bookId], updatedAt, deletedAt',
        tierLists: 'id, name, sortOrder, updatedAt, deletedAt',
        tierRanks: 'id, tierListId, sortOrder, updatedAt, deletedAt',
        tierEntries:
          'id, tierListId, rankId, bookId, &[tierListId+bookId], sortOrder, updatedAt, deletedAt',
        appearancePresets: 'id, name, updatedAt, deletedAt',
      })
      .upgrade(async (tx) => {
        await tx.table('meta').put({ key: 'schemaVersion', value: '5' });
      });

    // Version 6: additive schema for discovery feedback, preference snapshots and cached results.
    // Idempotent and non-destructive: existing stores and rows are untouched.
    this.version(6)
      .stores({
        books:
          'id, title, author, status, favorite, series, createdAt, updatedAt, deletedAt, *genres, *tags',
        meta: 'key',
        ratingCriteria: 'id, name, sortOrder, updatedAt, deletedAt',
        ratingPresets: 'id, name, genre, updatedAt, deletedAt',
        criterionRatings: 'id, bookId, criterionId, &[bookId+criterionId], updatedAt',
        journalEntries: 'id, &bookId, startDate, endDate, updatedAt, deletedAt',
        journalQuotes: 'id, bookId, entryId, isSpoiler, createdAt, updatedAt, deletedAt',
        characters: 'id, bookId, name, isFavorite, updatedAt, deletedAt',
        characterRelationships: 'id, bookId, fromCharacterId, toCharacterId, updatedAt, deletedAt',
        rooms: 'id, name, sortOrder, updatedAt, deletedAt',
        shelves: 'id, roomId, name, x, y, width, height, sortOrder, updatedAt, deletedAt',
        shelfItems: 'id, roomId, shelfId, kind, x, y, zIndex, updatedAt, deletedAt',
        placements:
          'id, roomId, shelfId, bookId, position, x, y, zIndex, updatedAt, deletedAt',
        roomTemplates: 'id, name, createdAt, updatedAt, deletedAt',
        readingDays: 'id, date, bookId, &[date+bookId], updatedAt, deletedAt',
        tierLists: 'id, name, sortOrder, updatedAt, deletedAt',
        tierRanks: 'id, tierListId, sortOrder, updatedAt, deletedAt',
        tierEntries:
          'id, tierListId, rankId, bookId, &[tierListId+bookId], sortOrder, updatedAt, deletedAt',
        appearancePresets: 'id, name, updatedAt, deletedAt',
        recommendationFeedback: 'id, bookId, action, createdAt, updatedAt, deletedAt',
        preferenceSnapshots: 'id, createdAt, updatedAt, deletedAt',
        aiCache: 'id, createdAt, expiresAt',
      })
      .upgrade(async (tx) => {
        await tx.table('meta').put({ key: 'schemaVersion', value: '6' });
      });

    // Version 7: additive index for soft-deleted criterion ratings.
    // Existing ratings have no deletedAt (treated as active); no rows are removed or rewritten.
    this.version(7)
      .stores({
        books:
          'id, title, author, status, favorite, series, createdAt, updatedAt, deletedAt, *genres, *tags',
        meta: 'key',
        ratingCriteria: 'id, name, sortOrder, updatedAt, deletedAt',
        ratingPresets: 'id, name, genre, updatedAt, deletedAt',
        criterionRatings: 'id, bookId, criterionId, &[bookId+criterionId], updatedAt, deletedAt',
        journalEntries: 'id, &bookId, startDate, endDate, updatedAt, deletedAt',
        journalQuotes: 'id, bookId, entryId, isSpoiler, createdAt, updatedAt, deletedAt',
        characters: 'id, bookId, name, isFavorite, updatedAt, deletedAt',
        characterRelationships: 'id, bookId, fromCharacterId, toCharacterId, updatedAt, deletedAt',
        rooms: 'id, name, sortOrder, updatedAt, deletedAt',
        shelves: 'id, roomId, name, x, y, width, height, sortOrder, updatedAt, deletedAt',
        shelfItems: 'id, roomId, shelfId, kind, x, y, zIndex, updatedAt, deletedAt',
        placements:
          'id, roomId, shelfId, bookId, position, x, y, zIndex, updatedAt, deletedAt',
        roomTemplates: 'id, name, createdAt, updatedAt, deletedAt',
        readingDays: 'id, date, bookId, &[date+bookId], updatedAt, deletedAt',
        tierLists: 'id, name, sortOrder, updatedAt, deletedAt',
        tierRanks: 'id, tierListId, sortOrder, updatedAt, deletedAt',
        tierEntries:
          'id, tierListId, rankId, bookId, &[tierListId+bookId], sortOrder, updatedAt, deletedAt',
        appearancePresets: 'id, name, updatedAt, deletedAt',
        recommendationFeedback: 'id, bookId, action, createdAt, updatedAt, deletedAt',
        preferenceSnapshots: 'id, createdAt, updatedAt, deletedAt',
        aiCache: 'id, createdAt, expiresAt',
      })
      .upgrade(async (tx) => {
        await tx.table('meta').put({ key: 'schemaVersion', value: '7' });
      });

    // Version 8: additive schema for user collections and separate book-collection links.
    // A book stays a single entity in `books`; each collection membership is a `CollectionEntry`.
    // Existing stores and rows are untouched; no physical deletes.
    this.version(8)
      .stores({
        books:
          'id, title, author, status, favorite, series, createdAt, updatedAt, deletedAt, *genres, *tags',
        collections: 'id, name, sortOrder, updatedAt, deletedAt',
        collectionEntries:
          'id, collectionId, bookId, &[collectionId+bookId], sortOrder, updatedAt, deletedAt',
        meta: 'key',
        ratingCriteria: 'id, name, sortOrder, updatedAt, deletedAt',
        ratingPresets: 'id, name, genre, updatedAt, deletedAt',
        criterionRatings: 'id, bookId, criterionId, &[bookId+criterionId], updatedAt, deletedAt',
        journalEntries: 'id, &bookId, startDate, endDate, updatedAt, deletedAt',
        journalQuotes: 'id, bookId, entryId, isSpoiler, createdAt, updatedAt, deletedAt',
        characters: 'id, bookId, name, isFavorite, updatedAt, deletedAt',
        characterRelationships: 'id, bookId, fromCharacterId, toCharacterId, updatedAt, deletedAt',
        rooms: 'id, name, sortOrder, updatedAt, deletedAt',
        shelves: 'id, roomId, name, x, y, width, height, sortOrder, updatedAt, deletedAt',
        shelfItems: 'id, roomId, shelfId, kind, x, y, zIndex, updatedAt, deletedAt',
        placements:
          'id, roomId, shelfId, bookId, position, x, y, zIndex, updatedAt, deletedAt',
        roomTemplates: 'id, name, createdAt, updatedAt, deletedAt',
        readingDays: 'id, date, bookId, &[date+bookId], updatedAt, deletedAt',
        tierLists: 'id, name, sortOrder, updatedAt, deletedAt',
        tierRanks: 'id, tierListId, sortOrder, updatedAt, deletedAt',
        tierEntries:
          'id, tierListId, rankId, bookId, &[tierListId+bookId], sortOrder, updatedAt, deletedAt',
        appearancePresets: 'id, name, updatedAt, deletedAt',
        recommendationFeedback: 'id, bookId, action, createdAt, updatedAt, deletedAt',
        preferenceSnapshots: 'id, createdAt, updatedAt, deletedAt',
        aiCache: 'id, createdAt, expiresAt',
      })
      .upgrade(async (tx) => {
        await tx.table('meta').put({ key: 'schemaVersion', value: '8' });
      });

    // Version 9: additive storage for user-uploaded appearance background images.
    // Stored as Blob in IndexedDB so they remain available offline and in ZIP backups.
    this.version(9)
      .stores({
        books:
          'id, title, author, status, favorite, series, createdAt, updatedAt, deletedAt, *genres, *tags',
        collections: 'id, name, sortOrder, updatedAt, deletedAt',
        collectionEntries:
          'id, collectionId, bookId, &[collectionId+bookId], sortOrder, updatedAt, deletedAt',
        meta: 'key',
        ratingCriteria: 'id, name, sortOrder, updatedAt, deletedAt',
        ratingPresets: 'id, name, genre, updatedAt, deletedAt',
        criterionRatings: 'id, bookId, criterionId, &[bookId+criterionId], updatedAt, deletedAt',
        journalEntries: 'id, &bookId, startDate, endDate, updatedAt, deletedAt',
        journalQuotes: 'id, bookId, entryId, isSpoiler, createdAt, updatedAt, deletedAt',
        characters: 'id, bookId, name, isFavorite, updatedAt, deletedAt',
        characterRelationships: 'id, bookId, fromCharacterId, toCharacterId, updatedAt, deletedAt',
        rooms: 'id, name, sortOrder, updatedAt, deletedAt',
        shelves: 'id, roomId, name, x, y, width, height, sortOrder, updatedAt, deletedAt',
        shelfItems: 'id, roomId, shelfId, kind, x, y, zIndex, updatedAt, deletedAt',
        placements:
          'id, roomId, shelfId, bookId, position, x, y, zIndex, updatedAt, deletedAt',
        roomTemplates: 'id, name, createdAt, updatedAt, deletedAt',
        readingDays: 'id, date, bookId, &[date+bookId], updatedAt, deletedAt',
        tierLists: 'id, name, sortOrder, updatedAt, deletedAt',
        tierRanks: 'id, tierListId, sortOrder, updatedAt, deletedAt',
        tierEntries:
          'id, tierListId, rankId, bookId, &[tierListId+bookId], sortOrder, updatedAt, deletedAt',
        appearancePresets: 'id, name, updatedAt, deletedAt',
        appearanceMedia: 'id, kind, updatedAt, deletedAt',
        recommendationFeedback: 'id, bookId, action, createdAt, updatedAt, deletedAt',
        preferenceSnapshots: 'id, createdAt, updatedAt, deletedAt',
        aiCache: 'id, createdAt, expiresAt',
      })
      .upgrade(async (tx) => {
        await tx.table('meta').put({ key: 'schemaVersion', value: '9' });
      });
  }
}

export const db = new ReadingTrackerDB();

export const DB_SCHEMA_VERSION = 9;
