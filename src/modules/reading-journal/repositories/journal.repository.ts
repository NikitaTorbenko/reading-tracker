import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import type {
  Character,
  CharacterInput,
  CharacterRelationship,
  CharacterRelationshipInput,
  JournalEntry,
  JournalEntryInput,
  JournalQuote,
  JournalQuoteInput,
} from '../types/journal';

function nowIso(): string {
  return new Date().toISOString();
}

export const journalRepository = {
  async getEntryByBookId(bookId: string): Promise<JournalEntry | undefined> {
    const entry = await db.journalEntries.where('bookId').equals(bookId).first();
    if (!entry || entry.deletedAt) return undefined;
    return entry;
  },

  async saveEntry(bookId: string, input: JournalEntryInput): Promise<JournalEntry> {
    const existing = await db.journalEntries.where('bookId').equals(bookId).first();
    const ts = nowIso();

    if (existing) {
      const updated: JournalEntry = {
        ...existing,
        ...input,
        id: existing.id,
        bookId: existing.bookId,
        createdAt: existing.createdAt,
        updatedAt: ts,
        deletedAt: null,
      };
      await db.journalEntries.put(updated);
      return updated;
    }

    const row: JournalEntry = {
      ...input,
      id: createId(),
      bookId,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.journalEntries.add(row);
    return row;
  },

  async listEntries(): Promise<JournalEntry[]> {
    const rows = await db.journalEntries.toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async listQuotesByBook(bookId: string): Promise<JournalQuote[]> {
    const rows = await db.journalQuotes.where('bookId').equals(bookId).toArray();
    return rows.filter((row) => !row.deletedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  async addQuote(input: JournalQuoteInput): Promise<JournalQuote> {
    const ts = nowIso();
    const row: JournalQuote = {
      ...input,
      id: createId(),
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.journalQuotes.add(row);
    return row;
  },

  async updateQuote(id: string, patch: Partial<JournalQuoteInput>): Promise<JournalQuote | undefined> {
    const existing = await db.journalQuotes.get(id);
    if (!existing || existing.deletedAt) return undefined;
    const updated: JournalQuote = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: nowIso(),
      deletedAt: existing.deletedAt ?? null,
    };
    await db.journalQuotes.put(updated);
    return updated;
  },

  async softDeleteQuote(id: string): Promise<void> {
    const existing = await db.journalQuotes.get(id);
    if (!existing || existing.deletedAt) return;
    const ts = nowIso();
    await db.journalQuotes.put({ ...existing, deletedAt: ts, updatedAt: ts });
  },

  async listCharactersByBook(bookId: string): Promise<Character[]> {
    const rows = await db.characters.where('bookId').equals(bookId).toArray();
    return rows.filter((row) => !row.deletedAt).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  },

  async addCharacter(input: CharacterInput): Promise<Character> {
    const ts = nowIso();
    const row: Character = {
      ...input,
      id: createId(),
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.characters.add(row);
    return row;
  },

  async updateCharacter(id: string, patch: Partial<CharacterInput>): Promise<Character | undefined> {
    const existing = await db.characters.get(id);
    if (!existing || existing.deletedAt) return undefined;
    const updated: Character = {
      ...existing,
      ...patch,
      id: existing.id,
      bookId: existing.bookId,
      createdAt: existing.createdAt,
      updatedAt: nowIso(),
      deletedAt: existing.deletedAt ?? null,
    };
    await db.characters.put(updated);
    return updated;
  },

  async softDeleteCharacter(id: string): Promise<void> {
    const ts = nowIso();
    await db.transaction('rw', [db.characters, db.characterRelationships], async () => {
      const existing = await db.characters.get(id);
      if (!existing || existing.deletedAt) return;
      await db.characters.put({ ...existing, deletedAt: ts, updatedAt: ts });
      const relationships = await db.characterRelationships.where('bookId').equals(existing.bookId).toArray();
      for (const rel of relationships) {
        if (!rel.deletedAt && (rel.fromCharacterId === id || rel.toCharacterId === id)) {
          await db.characterRelationships.put({ ...rel, deletedAt: ts, updatedAt: ts });
        }
      }
    });
  },

  async listRelationshipsByBook(bookId: string): Promise<CharacterRelationship[]> {
    const rows = await db.characterRelationships.where('bookId').equals(bookId).toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async addRelationship(input: CharacterRelationshipInput): Promise<CharacterRelationship> {
    const ts = nowIso();
    const row: CharacterRelationship = {
      ...input,
      id: createId(),
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.characterRelationships.add(row);
    return row;
  },

  async softDeleteRelationship(id: string): Promise<void> {
    const existing = await db.characterRelationships.get(id);
    if (!existing || existing.deletedAt) return;
    const ts = nowIso();
    await db.characterRelationships.put({ ...existing, deletedAt: ts, updatedAt: ts });
  },
};
