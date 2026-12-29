import { z } from 'zod';
import { parseDateKey } from '../../../shared/utils/date';

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Формат даты: ГГГГ-ММ-ДД')
  .refine((value) => parseDateKey(value) !== null, 'Указана несуществующая дата')
  .nullable();

export const journalEntryInputSchema = z.object({
  overallRating: z.number().min(0).max(10).nullable(),
  impressions: z.string().max(10000),
  notes: z.string().max(10000),
  pros: z.array(z.string().trim().max(500)),
  cons: z.array(z.string().trim().max(500)),
  favoriteScenes: z.array(z.string().trim().max(500)),
  startDate: dateStringSchema,
  endDate: dateStringSchema,
  spoilerWarningNotes: z.boolean(),
});

export const journalQuoteInputSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  page: z.number().int().positive().nullable().optional(),
  isSpoiler: z.boolean(),
  note: z.string().max(1000).optional(),
});

export const characterInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  role: z.string().trim().max(160).optional(),
  rating: z.number().min(0).max(10).nullable(),
  notes: z.string().max(5000),
  isFavorite: z.boolean(),
  imageBlob: z.instanceof(Blob).nullable().optional(),
});

export const characterRelationshipInputSchema = z.object({
  fromCharacterId: z.string().min(1),
  toCharacterId: z.string().min(1),
  label: z.string().trim().min(1).max(100),
  description: z.string().max(2000),
  isSpoiler: z.boolean(),
});
