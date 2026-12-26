import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import {
  DEFAULT_APPEARANCE,
  type AppearanceConfig,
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
      const candidate = {
        ...DEFAULT_APPEARANCE,
        ...(JSON.parse(row.value) as Partial<AppearanceConfig>),
      };
      return appearanceConfigSchema.parse(candidate);
    } catch (error) {
      console.warn('[appearance] stored config is invalid, using defaults', error);
      return { ...DEFAULT_APPEARANCE, customColors: { ...DEFAULT_APPEARANCE.customColors } };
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
};
