import { z } from 'zod';
import {
  BASE_STYLES,
  COLOR_THEMES,
  DECOR_TEXTURES,
} from '../types/customization';

const colorHexSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Ожидается цвет в формате #RRGGBB');

export const appearanceConfigSchema = z.object({
  theme: z.enum(COLOR_THEMES),
  structure: z.enum(BASE_STYLES),
  palette: z.enum(BASE_STYLES),
  typography: z.enum(BASE_STYLES),
  decor: z.enum(BASE_STYLES),
  customTexture: z.enum(DECOR_TEXTURES),
  customColors: z.object({
    bg: colorHexSchema,
    surface: colorHexSchema,
    accent: colorHexSchema,
    heading: colorHexSchema,
  }),
  customBackgroundId: z.string().nullable().default(null),
  customBackgroundOpacity: z.number().min(0.05).max(0.6).default(0.25),
});
