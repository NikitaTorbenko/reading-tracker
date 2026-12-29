import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import { clampRating } from '../utils/rating';
import type {
  BookCriterionRating,
  RatingCriterion,
  RatingCriterionInput,
  RatingPreset,
  RatingPresetInput,
} from '../types/rating';

function nowIso(): string {
  return new Date().toISOString();
}

export const ratingCriteriaRepository = {
  async list(): Promise<RatingCriterion[]> {
    const rows = await db.ratingCriteria.orderBy('sortOrder').toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async create(input: RatingCriterionInput): Promise<RatingCriterion> {
    const ts = nowIso();
    const row: RatingCriterion = {
      ...input,
      id: createId(),
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.ratingCriteria.add(row);
    return row;
  },

  async update(id: string, patch: Partial<RatingCriterionInput>): Promise<RatingCriterion | undefined> {
    return db.transaction('rw', [db.ratingCriteria, db.criterionRatings], async () => {
      const existing = await db.ratingCriteria.get(id);
      if (!existing || existing.deletedAt) return undefined;
      const updated: RatingCriterion = {
        ...existing,
        ...patch,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: nowIso(),
        deletedAt: existing.deletedAt ?? null,
      };
      await db.ratingCriteria.put(updated);
      // Clamp existing ratings when the range shrinks or shifts; never leave out-of-range values.
      if (updated.min !== existing.min || updated.max !== existing.max) {
        const ratings = await db.criterionRatings.where('criterionId').equals(id).toArray();
        for (const rating of ratings) {
          if (rating.deletedAt) continue;
          const clamped = clampRating(rating.value, updated);
          if (clamped !== rating.value) {
            await db.criterionRatings.put({ ...rating, value: clamped, updatedAt: nowIso() });
          }
        }
      }
      return updated;
    });
  },

  async softDelete(id: string): Promise<void> {
    // Keep this method consistent with removeWithDependencies so ratings, presets
    // and profiles never retain references to a deleted criterion.
    await this.removeWithDependencies(id);
  },

  /**
   * Soft-deletes a criterion together with its ratings and prunes stale references
   * in presets and per-book profiles in a single Dexie transaction.
   */
  async removeWithDependencies(id: string): Promise<{
    presets: RatingPreset[];
    profiles: Array<{ bookId: string; profile: BookRatingProfile }>;
  }> {
    return db.transaction(
      'rw',
      [db.ratingCriteria, db.criterionRatings, db.ratingPresets, db.meta],
      async () => {
        const criterion = await db.ratingCriteria.get(id);
        if (!criterion || criterion.deletedAt) return { presets: [], profiles: [] };
        const ts = nowIso();
        await db.ratingCriteria.put({ ...criterion, deletedAt: ts, updatedAt: ts });

        const ratings = await db.criterionRatings.where('criterionId').equals(id).toArray();
        await db.criterionRatings.bulkPut(
          ratings
            .filter((row) => !row.deletedAt)
            .map((row) => ({ ...row, deletedAt: ts, updatedAt: ts })),
        );

        const presets = await db.ratingPresets.toArray();
        const updatedPresets: RatingPreset[] = [];
        for (const preset of presets) {
          if (preset.deletedAt || !preset.criterionIds.includes(id)) continue;
          const updated: RatingPreset = {
            ...preset,
            criterionIds: preset.criterionIds.filter((cid) => cid !== id),
            updatedAt: ts,
          };
          await db.ratingPresets.put(updated);
          updatedPresets.push(updated);
        }

        const metaRows = await db.meta.where('key').startsWith('rating:profile:').toArray();
        const updatedProfiles: Array<{ bookId: string; profile: BookRatingProfile }> = [];
        for (const row of metaRows) {
          let parsed: BookRatingProfile;
          try {
            parsed = JSON.parse(row.value) as BookRatingProfile;
          } catch {
            continue;
          }
          if (!Array.isArray(parsed.criterionIds) || !parsed.criterionIds.includes(id)) continue;
          const profile: BookRatingProfile = {
            presetId: parsed.presetId ?? null,
            criterionIds: parsed.criterionIds.filter((cid) => cid !== id),
          };
          await db.meta.put({ key: row.key, value: JSON.stringify(profile) });
          updatedProfiles.push({ bookId: row.key.slice('rating:profile:'.length), profile });
        }

        return { presets: updatedPresets, profiles: updatedProfiles };
      },
    );
  },

  async seedDefaults(defaults: RatingCriterionInput[]): Promise<void> {
    const existing = await db.ratingCriteria.count();
    if (existing > 0) return;
    await db.transaction('rw', db.ratingCriteria, async () => {
      if ((await db.ratingCriteria.count()) > 0) return;
      const ts = nowIso();
      await db.ratingCriteria.bulkAdd(
        defaults.map((item) => ({
          ...item,
          id: createId(),
          createdAt: ts,
          updatedAt: ts,
          deletedAt: null,
        })),
      );
    });
  },
};

export const ratingPresetsRepository = {
  async list(): Promise<RatingPreset[]> {
    const rows = await db.ratingPresets.orderBy('name').toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async create(input: RatingPresetInput): Promise<RatingPreset> {
    const ts = nowIso();
    const row: RatingPreset = {
      ...input,
      id: createId(),
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.ratingPresets.add(row);
    return row;
  },

  async update(id: string, patch: Partial<RatingPresetInput>): Promise<RatingPreset | undefined> {
    const existing = await db.ratingPresets.get(id);
    if (!existing || existing.deletedAt) return undefined;
    const updated: RatingPreset = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: nowIso(),
      deletedAt: existing.deletedAt ?? null,
    };
    await db.ratingPresets.put(updated);
    return updated;
  },

  async softDelete(id: string): Promise<void> {
    const existing = await db.ratingPresets.get(id);
    if (!existing || existing.deletedAt) return;
    const ts = nowIso();
    await db.ratingPresets.put({ ...existing, deletedAt: ts, updatedAt: ts });
  },
};

export interface BookRatingProfile {
  presetId: string | null;
  criterionIds: string[];
}

export const bookRatingProfileRepository = {
  async get(bookId: string): Promise<BookRatingProfile | null> {
    const row = await db.meta.get(`rating:profile:${bookId}`);
    if (!row) return null;
    try {
      const parsed = JSON.parse(row.value) as BookRatingProfile;
      if (!Array.isArray(parsed.criterionIds)) return null;
      return parsed;
    } catch {
      return null;
    }
  },

  async set(bookId: string, profile: BookRatingProfile): Promise<void> {
    await db.meta.put({ key: `rating:profile:${bookId}`, value: JSON.stringify(profile) });
  },
};

export const criterionRatingsRepository = {
  async listForBook(bookId: string): Promise<BookCriterionRating[]> {
    const rows = await db.criterionRatings.where('bookId').equals(bookId).toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async setValue(bookId: string, criterionId: string, value: number): Promise<BookCriterionRating> {
    if (!Number.isFinite(value)) throw new Error('Оценка должна быть конечным числом.');
    const criterion = await db.ratingCriteria.get(criterionId);
    if (!criterion || criterion.deletedAt) {
      throw new Error('Нельзя оценить по удалённому или несуществующему критерию.');
    }
    const safeValue = clampRating(value, criterion);
    const existing = await db.criterionRatings
      .where('[bookId+criterionId]')
      .equals([bookId, criterionId])
      .first();
    const ts = nowIso();

    if (existing) {
      // Reuse stable ID when reviving a soft-deleted rating (unique [bookId+criterionId] index).
      const updated: BookCriterionRating = {
        ...existing,
        value: safeValue,
        updatedAt: ts,
        deletedAt: null,
      };
      await db.criterionRatings.put(updated);
      return updated;
    }

    const row: BookCriterionRating = {
      id: createId(),
      bookId,
      criterionId,
      value: safeValue,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.criterionRatings.add(row);
    return row;
  },

  async clearForCriterion(criterionId: string): Promise<void> {
    const rows = await db.criterionRatings.where('criterionId').equals(criterionId).toArray();
    if (rows.length === 0) return;
    const ts = nowIso();
    await db.criterionRatings.bulkPut(
      rows.filter((row) => !row.deletedAt).map((row) => ({ ...row, deletedAt: ts, updatedAt: ts })),
    );
  },
};
