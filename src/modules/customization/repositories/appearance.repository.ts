import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import {
  DEFAULT_APPEARANCE,
  type AppearanceConfig,
  type AppearancePreset,
} from '../types/customization';

const CONFIG_KEY = 'appearance:config';

function nowIso(): string {
  return new Date().toISOString();
}

export const appearanceRepository = {
  async getConfig(): Promise<AppearanceConfig> {
    const row = await db.meta.get(CONFIG_KEY);
    if (!row) return { ...DEFAULT_APPEARANCE, customColors: { ...DEFAULT_APPEARANCE.customColors } };
    try {
      const parsed = JSON.parse(row.value) as AppearanceConfig;
      return {
        ...DEFAULT_APPEARANCE,
        ...parsed,
        customColors: { ...DEFAULT_APPEARANCE.customColors, ...(parsed.customColors ?? {}) },
      };
    } catch {
      return { ...DEFAULT_APPEARANCE, customColors: { ...DEFAULT_APPEARANCE.customColors } };
    }
  },

  async saveConfig(config: AppearanceConfig): Promise<void> {
    await db.meta.put({ key: CONFIG_KEY, value: JSON.stringify(config) });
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
      config: JSON.parse(JSON.stringify(config)) as AppearanceConfig,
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
};
