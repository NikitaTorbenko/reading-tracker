import { z } from 'zod';
import type { EntityId, SoftDeletable, Timestamped } from '../../../shared/types/entity';

export interface Collection extends Timestamped, SoftDeletable {
  id: EntityId;
  name: string;
  description?: string;
  color?: string;
  sortOrder: number;
}

/** Separate link between an existing book and a user collection (never a book copy). */
export interface CollectionEntry extends Timestamped, SoftDeletable {
  id: EntityId;
  collectionId: EntityId;
  bookId: EntityId;
  sortOrder: number;
}

export const collectionInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Ожидается цвет в формате #RRGGBB')
    .optional(),
  sortOrder: z.number().int().min(0),
});

export type CollectionInput = z.infer<typeof collectionInputSchema>;
