import { defineStore } from 'pinia';
import {
  characterInputSchema,
  characterRelationshipInputSchema,
  journalEntryInputSchema,
  journalQuoteInputSchema,
} from '../schemas/journal.schema';
import { journalRepository } from '../repositories/journal.repository';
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

interface BookJournalState {
  entry: JournalEntry | null;
  quotes: JournalQuote[];
  characters: Character[];
  relationships: CharacterRelationship[];
  isLoading: boolean;
  error: string | null;
}

export const useJournalStore = defineStore('journal', {
  state: () => ({
    byBook: {} as Record<string, BookJournalState>,
    error: null as string | null,
  }),

  getters: {
    getBookState(state) {
      return (bookId: string): BookJournalState =>
        state.byBook[bookId] ?? {
          entry: null,
          quotes: [],
          characters: [],
          relationships: [],
          isLoading: false,
          error: null,
        };
    },
    allEntries(state): JournalEntry[] {
      return Object.values(state.byBook)
        .map((s) => s.entry)
        .filter((entry): entry is JournalEntry => Boolean(entry));
    },
  },

  actions: {
    ensureState(bookId: string): BookJournalState {
      if (!this.byBook[bookId]) {
        this.byBook[bookId] = {
          entry: null,
          quotes: [],
          characters: [],
          relationships: [],
          isLoading: false,
          error: null,
        };
      }
      return this.byBook[bookId];
    },

    async loadAllEntries() {
      this.error = null;
      try {
        const entries = await journalRepository.listEntries();
        for (const entry of entries) {
          this.ensureState(entry.bookId).entry = entry;
        }
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось загрузить записи дневника.';
        console.error('[journal] loadAllEntries failed', error);
      }
    },

    async loadBook(bookId: string) {
      const state = this.ensureState(bookId);
      state.isLoading = true;
      state.error = null;
      try {
        const [entry, quotes, characters, relationships] = await Promise.all([
          journalRepository.getEntryByBookId(bookId),
          journalRepository.listQuotesByBook(bookId),
          journalRepository.listCharactersByBook(bookId),
          journalRepository.listRelationshipsByBook(bookId),
        ]);
        state.entry = entry ?? null;
        state.quotes = quotes;
        state.characters = characters;
        state.relationships = relationships;
      } catch (error) {
        state.error =
          error instanceof Error ? error.message : 'Не удалось загрузить дневник книги.';
        console.error('[journal] loadBook failed', error);
      } finally {
        state.isLoading = false;
      }
    },

    async saveEntry(bookId: string, input: JournalEntryInput) {
      const state = this.ensureState(bookId);
      const parsed = journalEntryInputSchema.parse(input);
      const saved = await journalRepository.saveEntry(bookId, parsed);
      state.entry = saved;
      return saved;
    },

    async addQuote(bookId: string, input: Omit<JournalQuoteInput, 'bookId' | 'entryId'>) {
      const state = this.ensureState(bookId);
      const entryId = state.entry?.id ?? null;
      const parsed = journalQuoteInputSchema.parse(input);
      const quote = await journalRepository.addQuote({ ...parsed, bookId, entryId });
      state.quotes = [...state.quotes, quote];
      return quote;
    },

    async updateQuote(bookId: string, id: string, patch: Partial<JournalQuoteInput>) {
      const state = this.ensureState(bookId);
      const updated = await journalRepository.updateQuote(id, patch);
      if (updated) {
        state.quotes = state.quotes.map((q) => (q.id === id ? updated : q));
      }
      return updated;
    },

    async removeQuote(bookId: string, id: string) {
      const state = this.ensureState(bookId);
      await journalRepository.softDeleteQuote(id);
      state.quotes = state.quotes.filter((q) => q.id !== id);
    },

    async addCharacter(bookId: string, input: Omit<CharacterInput, 'bookId'>) {
      const state = this.ensureState(bookId);
      const parsed = characterInputSchema.parse(input);
      const character = await journalRepository.addCharacter({ ...parsed, bookId });
      state.characters = [...state.characters, character].sort((a, b) =>
        a.name.localeCompare(b.name, 'ru'),
      );
      return character;
    },

    async updateCharacter(bookId: string, id: string, patch: Partial<CharacterInput>) {
      const state = this.ensureState(bookId);
      const updated = await journalRepository.updateCharacter(id, patch);
      if (updated) {
        state.characters = state.characters.map((c) => (c.id === id ? updated : c));
      }
      return updated;
    },

    async removeCharacter(bookId: string, id: string) {
      const state = this.ensureState(bookId);
      await journalRepository.softDeleteCharacter(id);
      state.characters = state.characters.filter((c) => c.id !== id);
      state.relationships = state.relationships.filter(
        (r) => r.fromCharacterId !== id && r.toCharacterId !== id,
      );
    },

    async addRelationship(bookId: string, input: Omit<CharacterRelationshipInput, 'bookId'>) {
      const state = this.ensureState(bookId);
      const parsed = characterRelationshipInputSchema.parse(input);
      const relationship = await journalRepository.addRelationship({ ...parsed, bookId });
      state.relationships = [...state.relationships, relationship];
      return relationship;
    },

    async removeRelationship(bookId: string, id: string) {
      const state = this.ensureState(bookId);
      await journalRepository.softDeleteRelationship(id);
      state.relationships = state.relationships.filter((r) => r.id !== id);
    },
  },
});
