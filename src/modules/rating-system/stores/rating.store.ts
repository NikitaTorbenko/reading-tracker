import { defineStore } from 'pinia';
import {
  bookRatingProfileRepository,
  criterionRatingsRepository,
  ratingCriteriaRepository,
  ratingPresetsRepository,
  type BookRatingProfile,
} from '../repositories/rating.repository';
import type {
  BookCriterionRating,
  RatingCriterion,
  RatingCriterionInput,
  RatingPreset,
  RatingPresetInput,
} from '../types/rating';
import { clampRating, normalizeRating } from '../utils/rating';
import { ratingCriterionInputSchema, ratingPresetInputSchema } from '../schemas/rating.schema';

export const DEFAULT_RATING_CRITERIA: RatingCriterionInput[] = [
  { name: 'Сюжет', description: 'Захватывает ли история, логичность и повороты', min: 0, max: 10, step: 1, weight: 1, visualization: 'slider', sortOrder: 0, isDefault: true },
  { name: 'Персонажи', description: 'Глубина, развитие и убедительность героев', min: 0, max: 10, step: 1, weight: 1, visualization: 'slider', sortOrder: 1, isDefault: true },
  { name: 'Эмоции', description: 'Насколько книга затронула и вызвала отклик', min: 0, max: 10, step: 1, weight: 1, visualization: 'slider', sortOrder: 2, isDefault: true },
  { name: 'Страсть', description: 'Накал чувств и страстных линий', min: 0, max: 10, step: 1, weight: 1, visualization: 'slider', sortOrder: 3, isDefault: true },
  { name: 'Жестокость', description: 'Интенсивность тяжёлых сцен (оценка выразительности, не одобрения)', min: 0, max: 10, step: 1, weight: 1, visualization: 'slider', sortOrder: 4, isDefault: true },
  { name: 'Атмосфера', description: 'Мир, настроение и погружение', min: 0, max: 10, step: 1, weight: 1, visualization: 'slider', sortOrder: 5, isDefault: true },
  { name: 'Динамика', description: 'Темп и ритм повествования', min: 0, max: 10, step: 1, weight: 1, visualization: 'slider', sortOrder: 6, isDefault: true },
  { name: 'Финал', description: 'Завершение и послевкусие', min: 0, max: 10, step: 1, weight: 1, visualization: 'slider', sortOrder: 7, isDefault: true },
];

interface RatingState {
  criteria: RatingCriterion[];
  presets: RatingPreset[];
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;
  bookRatings: Record<string, BookCriterionRating[]>;
  bookProfiles: Record<string, BookRatingProfile | null>;
}

export const useRatingStore = defineStore('rating', {
  state: (): RatingState => ({
    criteria: [],
    presets: [],
    isLoading: false,
    isInitialized: false,
    error: null,
    bookRatings: {},
    bookProfiles: {},
  }),

  getters: {
    activeCriteria(state): RatingCriterion[] {
      return [...state.criteria].sort((a, b) => a.sortOrder - b.sortOrder);
    },
    getCriterionById(state) {
      return (id: string): RatingCriterion | undefined => state.criteria.find((c) => c.id === id);
    },
    activeCriteriaForBook(state) {
      return (bookId: string): RatingCriterion[] => {
        const all = [...state.criteria].sort((a, b) => a.sortOrder - b.sortOrder);
        const profile = state.bookProfiles[bookId];
        if (!profile || profile.criterionIds.length === 0) return all;
        const byId = new Map(all.map((c) => [c.id, c]));
        const selected = profile.criterionIds
          .map((id) => byId.get(id))
          .filter((c): c is RatingCriterion => Boolean(c));
        return selected.length > 0 ? selected : all;
      };
    },
    getRatingsForBook(state) {
      return (bookId: string): BookCriterionRating[] => state.bookRatings[bookId] ?? [];
    },
    weightedAverage(state) {
      return (bookId: string): number | null => {
        const ratings = state.bookRatings[bookId] ?? [];
        if (ratings.length === 0) return null;
        let totalWeight = 0;
        let weightedSum = 0;

        const activeIds = state.bookProfiles[bookId]?.criterionIds;

        for (const rating of ratings) {
          if (activeIds && activeIds.length > 0 && !activeIds.includes(rating.criterionId)) {
            continue;
          }
          const criterion = state.criteria.find((c) => c.id === rating.criterionId);
          if (!criterion) continue;
          const weight = Math.max(0, criterion.weight);
          const normalized = normalizeRating(rating.value, criterion);
          weightedSum += normalized * 10 * weight;
          totalWeight += weight;
        }

        if (totalWeight === 0) return null;
        return Math.round((weightedSum / totalWeight) * 10) / 10;
      };
    },
  },

  actions: {
    async load() {
      this.isLoading = true;
      this.error = null;
      try {
        await ratingCriteriaRepository.seedDefaults(DEFAULT_RATING_CRITERIA);
        this.criteria = await ratingCriteriaRepository.list();
        this.presets = await ratingPresetsRepository.list();
        this.isInitialized = true;
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось загрузить критерии оценок.';
        console.error('[rating] load failed', error);
      } finally {
        this.isLoading = false;
      }
    },

    async addCriterion(input: RatingCriterionInput) {
      const parsed = ratingCriterionInputSchema.parse(input);
      const row = await ratingCriteriaRepository.create(parsed);
      this.criteria = [...this.criteria, row];
      return row;
    },

    async updateCriterion(id: string, patch: Partial<RatingCriterionInput>) {
      const parsed = ratingCriterionInputSchema.partial().parse(patch);
      const updated = await ratingCriteriaRepository.update(id, parsed);
      if (updated) {
        this.criteria = this.criteria.map((c) => (c.id === id ? updated : c));
        // Existing ratings are clamped in the repository; refresh in-memory state too.
        if (parsed.min !== undefined || parsed.max !== undefined) {
          await this.loadBookRatingsForCriteria(id, updated);
        }
      }
      return updated;
    },

    async loadBookRatingsForCriteria(criterionId: string, criterion: RatingCriterion) {
      for (const [bookId, rows] of Object.entries(this.bookRatings)) {
        if (!rows.some((r) => r.criterionId === criterionId)) continue;
        this.bookRatings[bookId] = rows.map((r) =>
          r.criterionId === criterionId ? { ...r, value: clampRating(r.value, criterion) } : r,
        );
      }
    },

    async removeCriterion(id: string) {
      const { presets, profiles } = await ratingCriteriaRepository.removeWithDependencies(id);
      this.criteria = this.criteria.filter((c) => c.id !== id);
      const presetMap = new Map(presets.map((p) => [p.id, p]));
      this.presets = this.presets.map((p) => presetMap.get(p.id) ?? p);
      for (const { bookId, profile } of profiles) {
        this.bookProfiles[bookId] = profile;
      }
      for (const bookId of Object.keys(this.bookRatings)) {
        this.bookRatings[bookId] = this.bookRatings[bookId].filter((r) => r.criterionId !== id);
      }
    },

    async addPreset(input: RatingPresetInput) {
      const parsed = ratingPresetInputSchema.parse(input);
      const row = await ratingPresetsRepository.create(parsed);
      this.presets = [...this.presets, row].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      return row;
    },

    async updatePreset(id: string, patch: Partial<RatingPresetInput>) {
      const parsed = ratingPresetInputSchema.partial().parse(patch);
      const updated = await ratingPresetsRepository.update(id, parsed);
      if (updated) {
        this.presets = this.presets.map((p) => (p.id === id ? updated : p));
      }
      return updated;
    },

    async removePreset(id: string) {
      await ratingPresetsRepository.softDelete(id);
      this.presets = this.presets.filter((p) => p.id !== id);
    },

    async loadBookRatings(bookId: string) {
      try {
        const [rows, profile] = await Promise.all([
          criterionRatingsRepository.listForBook(bookId),
          bookRatingProfileRepository.get(bookId),
        ]);
        this.bookRatings[bookId] = rows;
        this.bookProfiles[bookId] = profile;
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось загрузить оценки книги.';
        console.error('[rating] loadBookRatings failed', error);
      }
    },

    async applyPreset(bookId: string, presetId: string | null) {
      if (!presetId) {
        await bookRatingProfileRepository.set(bookId, { presetId: null, criterionIds: [] });
        this.bookProfiles[bookId] = null;
        return;
      }
      const preset = this.presets.find((p) => p.id === presetId);
      if (!preset) return;
      const validIds = preset.criterionIds.filter((id) => this.criteria.some((c) => c.id === id));
      const profile: BookRatingProfile = { presetId, criterionIds: validIds };
      await bookRatingProfileRepository.set(bookId, profile);
      this.bookProfiles[bookId] = profile;
    },

    async setBookRating(bookId: string, criterionId: string, value: number) {
      const criterion = this.criteria.find((c) => c.id === criterionId);
      const safeValue = criterion ? clampRating(value, criterion) : value;
      const row = await criterionRatingsRepository.setValue(bookId, criterionId, safeValue);
      const existing = this.bookRatings[bookId] ?? [];
      const without = existing.filter((r) => r.criterionId !== criterionId);
      this.bookRatings[bookId] = [...without, row];
    },
  },
});
