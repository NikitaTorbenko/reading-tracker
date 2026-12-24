import type { EntityId, SoftDeletable, Timestamped } from '../../../shared/types/entity';

export const CRITERION_VISUALIZATIONS = ['slider', 'stars', 'bars', 'number'] as const;
export type CriterionVisualization = (typeof CRITERION_VISUALIZATIONS)[number];

export const CRITERION_VISUALIZATION_LABELS: Record<CriterionVisualization, string> = {
  slider: 'Ползунок',
  stars: 'Звёзды',
  bars: 'Полосы',
  number: 'Число',
};

export interface RatingCriterion extends Timestamped, SoftDeletable {
  id: EntityId;
  name: string;
  description?: string;
  min: number;
  max: number;
  step: number;
  weight: number;
  visualization: CriterionVisualization;
  sortOrder: number;
  isDefault: boolean;
}

export type RatingCriterionInput = Omit<
  RatingCriterion,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

export interface RatingPreset extends Timestamped, SoftDeletable {
  id: EntityId;
  name: string;
  description?: string;
  genre?: string;
  criterionIds: EntityId[];
}

export type RatingPresetInput = Omit<
  RatingPreset,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

export interface BookCriterionRating extends Timestamped, SoftDeletable {
  id: EntityId;
  bookId: EntityId;
  criterionId: EntityId;
  value: number;
}
