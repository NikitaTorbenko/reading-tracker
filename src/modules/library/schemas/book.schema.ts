import { z } from 'zod';

export const bookStatusSchema = z.enum([
  'want_to_read',
  'reading',
  'read',
  'on_hold',
  'dropped',
]);

export const bookInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  author: z.string().trim().min(1).max(160),
  status: bookStatusSchema,
  coverBlob: z.instanceof(Blob).nullable().optional(),
  coverDataUrl: z.string().nullable().optional(),
  isbn: z.string().trim().max(32).optional(),
  publisher: z.string().trim().max(120).optional(),
  year: z.number().int().positive().nullable().optional(),
  pages: z.number().int().positive().nullable().optional(),
  genres: z.array(z.string().trim().min(1).max(60)),
  tags: z.array(z.string().trim().min(1).max(60)),
  series: z.string().trim().max(160).optional(),
  favorite: z.boolean(),
  notes: z.string().max(2000).optional(),
});
