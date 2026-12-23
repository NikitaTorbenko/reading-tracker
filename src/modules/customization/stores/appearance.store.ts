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
      this.config = {
        ...this.config,
        ...patch,
        customColors: { ...this.config.customColors, ...(patch.customColors ?? {}) },
      };
      applyToDom(this.config);
      await appearanceRepository.saveConfig(this.config);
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
      const preset = await appearanceRepository.savePreset(name, this.config);
      this.presets = [...this.presets, preset].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      return preset;
    },

    async applyPreset(presetId: string) {
      const preset = this.presets.find((p) => p.id === presetId);
      if (!preset) return;
      await this.applyPatch(preset.config);
    },

    async removePreset(id: string) {
      await appearanceRepository.softDeletePreset(id);
      this.presets = this.presets.filter((p) => p.id !== id);
    },
  },
});
