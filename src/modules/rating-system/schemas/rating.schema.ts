import { z } from 'zod';

export const criterionVisualizationSchema = z.enum(['slider', 'stars', 'bars', 'number']);

export const ratingCriterionInputSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(500).optional(),
    min: z.number().finite(),
    max: z.number().finite(),
    step: z.number().positive(),
    weight: z.number().min(0).max(100),
    visualization: criterionVisualizationSchema,
    sortOrder: z.number().int().min(0),
    isDefault: z.boolean(),
  })
  .refine((value) => value.max > value.min, {
    message: 'Максимум должен быть больше минимума.',
    path: ['max'],
  });

export const ratingPresetInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  genre: z.string().trim().max(100).optional(),
  criterionIds: z.array(z.string().min(1)),
});
