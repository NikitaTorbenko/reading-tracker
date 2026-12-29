import type { EntityId, SoftDeletable, Timestamped } from '../../../shared/types/entity';

export const COLOR_THEMES = ['light', 'dark'] as const;
export type ColorTheme = (typeof COLOR_THEMES)[number];

export const BASE_STYLES = ['cozy', 'minimal', 'dark_academia', 'custom'] as const;
export type BaseStyle = (typeof BASE_STYLES)[number];

export const BASE_STYLE_LABELS: Record<BaseStyle, string> = {
  cozy: 'Cozy / Pinterest',
  minimal: 'Minimal',
  dark_academia: 'Dark Academia',
  custom: 'Custom',
};

export const APPEARANCE_PARTS = ['structure', 'palette', 'typography', 'decor'] as const;
export type AppearancePart = (typeof APPEARANCE_PARTS)[number];

export const APPEARANCE_PART_LABELS: Record<AppearancePart, string> = {
  structure: 'Структура и атмосфера',
  palette: 'Палитра',
  typography: 'Шрифты',
  decor: 'Декор и текстуры',
};

export interface CustomColors {
  bg: string;
  surface: string;
  accent: string;
  heading: string;
}

/** Upper limit for a user-uploaded background image stored in IndexedDB. */
export const MAX_BACKGROUND_BYTES = 8 * 1024 * 1024;

export const DECOR_TEXTURES = ['none', 'paper', 'linen', 'stars'] as const;
export type DecorTexture = (typeof DECOR_TEXTURES)[number];

export const DECOR_TEXTURE_LABELS: Record<DecorTexture, string> = {
  none: 'Без текстуры',
  paper: 'Бумага',
  linen: 'Лён',
  stars: 'Звёзды',
};

export interface AppearanceConfig {
  theme: ColorTheme;
  structure: BaseStyle;
  palette: BaseStyle;
  typography: BaseStyle;
  decor: BaseStyle;
  customTexture: DecorTexture;
  customColors: CustomColors;
  /** Reference to an appearanceMedia row holding a user-uploaded background Blob. */
  customBackgroundId: EntityId | null;
  customBackgroundOpacity: number;
}

export interface AppearancePreset extends Timestamped, SoftDeletable {
  id: EntityId;
  name: string;
  config: AppearanceConfig;
}

export interface AppearanceMedia extends Timestamped, SoftDeletable {
  id: EntityId;
  kind: 'background';
  backgroundBlob: Blob;
}

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  theme: 'light',
  structure: 'cozy',
  palette: 'cozy',
  typography: 'cozy',
  decor: 'cozy',
  customTexture: 'paper',
  customColors: {
    bg: '#faf7f2',
    surface: '#ffffff',
    accent: '#a86d4f',
    heading: '#2f2a26',
  },
  customBackgroundId: null,
  customBackgroundOpacity: 0.25,
};
