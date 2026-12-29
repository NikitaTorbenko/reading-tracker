import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import {
  DEFAULT_APPEARANCE,
  type AppearanceConfig,
  type AppearanceMedia,
  type AppearancePreset,
} from '../types/customization';
import { appearanceConfigSchema } from '../schemas/appearance.schema';

const CONFIG_KEY = 'appearance:config';

function nowIso(): string {
  return new Date().toISOString();
}

export const appearanceRepository = {
  async getConfig(): Promise<AppearanceConfig> {
    const row = await db.meta.get(CONFIG_KEY);
    if (!row) return { ...DEFAULT_APPEARANCE, customColors: { ...DEFAULT_APPEARANCE.customColors } };
    try {
      const parsed = JSON.parse(row.value) as Partial<AppearanceConfig>;
      const candidate = {
        ...DEFAULT_APPEARANCE,
        ...parsed,
        customColors: { ...DEFAULT_APPEARANCE.customColors, ...(parsed.customColors ?? {}) },
      };
      return appearanceConfigSchema.parse(candidate);
    } catch (error) {
      // Never silently overwrite a malformed stored config with defaults: surface it to the user.
      console.error('[appearance] stored config is invalid', error);
      throw new Error(
        `Сохранённая конфигурация оформления повреждена и не загружена: ${error instanceof Error ? error.message : 'ошибка валидации'}. Существующая запись в базе не изменена.`,
      );
    }
  },

  async saveConfig(config: AppearanceConfig): Promise<void> {
    const valid = appearanceConfigSchema.parse(config);
    await db.meta.put({ key: CONFIG_KEY, value: JSON.stringify(valid) });
  },

  async listPresets(): Promise<AppearancePreset[]> {
    const rows = await db.appearancePresets.orderBy('name').toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async savePreset(name: string, config: AppearanceConfig): Promise<AppearancePreset> {
    const ts = nowIso();
    const row: AppearancePreset = {
      id: createId(),
      name,
      config: appearanceConfigSchema.parse(config),
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.appearancePresets.add(row);
    return row;
  },

  async softDeletePreset(id: string): Promise<void> {
    const existing = await db.appearancePresets.get(id);
    if (!existing || existing.deletedAt) return;
    const ts = nowIso();
    await db.appearancePresets.put({ ...existing, deletedAt: ts, updatedAt: ts });
  },

  async getBackground(id: string): Promise<Blob | null> {
    const row = await db.appearanceMedia.get(id);
    if (!row || row.deletedAt) return null;
    return row.backgroundBlob;
  },

  async saveBackground(blob: Blob): Promise<AppearanceMedia> {
    const ts = nowIso();
    const row: AppearanceMedia = {
      id: createId(),
      kind: 'background',
      backgroundBlob: blob,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.appearanceMedia.add(row);
    return row;
  },

  async softDeleteBackground(id: string): Promise<void> {
    const existing = await db.appearanceMedia.get(id);
    if (!existing || existing.deletedAt) return;
    const ts = nowIso();
    await db.appearanceMedia.put({ ...existing, deletedAt: ts, updatedAt: ts });
  },
};
