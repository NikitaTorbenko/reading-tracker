import { defineStore } from 'pinia';
import { appearanceRepository } from '../repositories/appearance.repository';
import {
  DEFAULT_APPEARANCE,
  type AppearanceConfig,
  type AppearancePreset,
} from '../types/customization';

interface AppearanceState {
  config: AppearanceConfig;
  presets: AppearancePreset[];
  isLoading: boolean;
  error: string | null;
}

function applyToDom(config: AppearanceConfig) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = config.theme;
  root.dataset.structure = config.structure;
  root.dataset.palette = config.palette;
  root.dataset.typography = config.typography;
  root.dataset.decor = config.decor;
  root.dataset.texture = config.decor === 'custom' ? config.customTexture : 'auto';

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
    isLoading: false,
    error: null,
  }),

  actions: {
    async load() {
      this.isLoading = true;
      this.error = null;
      try {
        const [config, presets] = await Promise.all([
          appearanceRepository.getConfig(),
          appearanceRepository.listPresets(),
        ]);
        this.config = config;
        this.presets = presets;
        applyToDom(config);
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
        this.config = next;
        applyToDom(next);
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось сохранить оформление.';
        console.error('[appearance] saveConfig failed', error);
        throw error;
      }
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
