import { defineStore } from 'pinia';
import { appearanceRepository } from '../repositories/appearance.repository';
import {
  DEFAULT_APPEARANCE,
  MAX_BACKGROUND_BYTES,
  type AppearanceConfig,
  type AppearancePreset,
} from '../types/customization';

interface AppearanceState {
  config: AppearanceConfig;
  presets: AppearancePreset[];
  backgroundId: string | null;
  backgroundUrl: string | null;
  isLoading: boolean;
  error: string | null;
}

function applyToDom(config: AppearanceConfig, backgroundUrl: string | null) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = config.theme;
  root.dataset.structure = config.structure;
  root.dataset.palette = config.palette;
  root.dataset.typography = config.typography;
  root.dataset.decor = config.decor;
  root.dataset.texture = config.decor === 'custom' ? config.customTexture : 'auto';
  root.dataset.background = backgroundUrl ? 'custom' : 'auto';
  root.style.setProperty('--custom-background-url', backgroundUrl ? `url("${backgroundUrl}")` : 'none');
  root.style.setProperty('--custom-background-opacity', String(config.customBackgroundOpacity));

  root.style.removeProperty('--custom-color-bg');
  root.style.removeProperty('--custom-color-surface');
  root.style.removeProperty('--custom-color-accent');
  root.style.removeProperty('--custom-color-heading');

  if (config.palette === 'custom') {
    root.style.setProperty('--custom-color-bg', config.customColors.bg);
    root.style.setProperty('--custom-color-surface', config.customColors.surface);
    root.style.setProperty('--custom-color-accent', config.customColors.accent);
    root.style.setProperty('--custom-color-heading', config.customColors.heading);
  }

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute(
      'content',
      config.palette === 'custom'
        ? config.customColors.accent
        : config.theme === 'dark'
          ? '#1d1a18'
          : '#a86d4f',
    );
  }
}

export const useAppearanceStore = defineStore('appearance', {
  state: (): AppearanceState => ({
    config: { ...DEFAULT_APPEARANCE, customColors: { ...DEFAULT_APPEARANCE.customColors } },
    presets: [],
    backgroundId: null,
    backgroundUrl: null,
    isLoading: false,
    error: null,
  }),

  actions: {
    setBackgroundUrl(url: string | null) {
      const previous = this.backgroundUrl;
      this.backgroundUrl = url;
      if (previous && typeof URL !== 'undefined') URL.revokeObjectURL(previous);
    },

    async syncBackground(config: AppearanceConfig) {
      const id = config.customBackgroundId;
      if (!id) {
        this.backgroundId = null;
        this.setBackgroundUrl(null);
        return;
      }
      if (this.backgroundId === id && this.backgroundUrl) return;
      const blob = await appearanceRepository.getBackground(id);
      if (!blob) {
        this.backgroundId = null;
        this.setBackgroundUrl(null);
        this.error = 'Изображение пользовательского фона не найдено в базе. Загрузите его заново.';
        return;
      }
      this.backgroundId = id;
      this.setBackgroundUrl(typeof URL !== 'undefined' ? URL.createObjectURL(blob) : null);
    },

    async load() {
      this.isLoading = true;
      this.error = null;
      try {
        const [config, presets] = await Promise.all([
          appearanceRepository.getConfig(),
          appearanceRepository.listPresets(),
        ]);
        await this.syncBackground(config);
        this.config = config;
        this.presets = presets;
        applyToDom(config, this.backgroundUrl);
      } catch (error) {
        this.error =
          error instanceof Error ? error.message : 'Не удалось загрузить оформление.';
        console.error('[appearance] load failed', error);
      } finally {
        this.isLoading = false;
      }
    },

    async applyPatch(patch: Partial<AppearanceConfig>) {
      const next: AppearanceConfig = {
        ...this.config,
        ...patch,
        customColors: { ...this.config.customColors, ...(patch.customColors ?? {}) },
      };
      // Persist first: a failed IndexedDB write must not leave the UI showing an unsaved theme.
      this.error = null;
      try {
        await appearanceRepository.saveConfig(next);
        await this.syncBackground(next);
        this.config = next;
        applyToDom(next, this.backgroundUrl);
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось сохранить оформление.';
        console.error('[appearance] saveConfig failed', error);
        throw error;
      }
    },

    async uploadBackground(file: File) {
      if (!file.type.startsWith('image/')) {
        this.error = 'Выберите файл изображения (PNG, JPEG, WebP или GIF).';
        return;
      }
      if (file.size > MAX_BACKGROUND_BYTES) {
        this.error = 'Изображение фона слишком большое (максимум 8 МБ).';
        return;
      }
      this.error = null;
      try {
        const row = await appearanceRepository.saveBackground(file);
        try {
          await this.applyPatch({ customBackgroundId: row.id });
        } catch (error) {
          try {
            await appearanceRepository.softDeleteBackground(row.id);
          } catch {
            // Preserve the primary save error.
          }
          throw error;
        }
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось сохранить фон.';
        console.error('[appearance] uploadBackground failed', error);
        throw error;
      }
    },

    async clearBackground() {
      await this.applyPatch({ customBackgroundId: null });
    },

    async applyStylePreset(style: AppearanceConfig['palette']) {
      await this.applyPatch({
        structure: style,
        palette: style,
        typography: style,
        decor: style,
      });
    },

    async savePreset(name: string) {
      this.error = null;
      try {
        const preset = await appearanceRepository.savePreset(name, this.config);
        this.presets = [...this.presets, preset].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
        return preset;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось сохранить пресет.';
        console.error('[appearance] savePreset failed', error);
        throw error;
      }
    },

    async applyPreset(presetId: string) {
      const preset = this.presets.find((p) => p.id === presetId);
      if (!preset) return;
      await this.applyPatch(preset.config);
    },

    async removePreset(id: string) {
      this.error = null;
      try {
        await appearanceRepository.softDeletePreset(id);
        this.presets = this.presets.filter((p) => p.id !== id);
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось удалить пресет.';
        console.error('[appearance] softDeletePreset failed', error);
        throw error;
      }
    },
  },
});
