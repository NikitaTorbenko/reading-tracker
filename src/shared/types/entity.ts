export type EntityId = string;

export interface Timestamped {
  createdAt: string;
  updatedAt: string;
}

export interface SoftDeletable {
  deletedAt?: string | null;
}
