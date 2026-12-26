import type { RatingCriterion } from '../types/rating';

/** Keeps stored/user-edited values inside the criterion's current range. */
export function clampRating(value: number, criterion: Pick<RatingCriterion, 'min' | 'max'>): number {
  if (!Number.isFinite(value)) return criterion.min;
  return Math.min(criterion.max, Math.max(criterion.min, value));
}

/** Returns 0..1 for a value within the criterion's current range. */
export function normalizeRating(
  value: number,
  criterion: Pick<RatingCriterion, 'min' | 'max'>,
): number {
  const span = criterion.max - criterion.min;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, (clampRating(value, criterion) - criterion.min) / span));
}
