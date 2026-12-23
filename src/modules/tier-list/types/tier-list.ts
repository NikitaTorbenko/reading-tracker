import type { EntityId, SoftDeletable, Timestamped } from '../../../shared/types/entity';

export interface TierList extends Timestamped, SoftDeletable {
  id: EntityId;
  name: string;
  description?: string;
  sortOrder: number;
}

export interface TierRank extends Timestamped, SoftDeletable {
  id: EntityId;
  tierListId: EntityId;
  label: string;
  color: string;
  sortOrder: number;
}

/** Placement of an existing book in one independent tier list. Never copies book data. */
export interface TierEntry extends Timestamped, SoftDeletable {
  id: EntityId;
  tierListId: EntityId;
  rankId: EntityId;
  bookId: EntityId;
  note?: string;
  sortOrder: number;
}
