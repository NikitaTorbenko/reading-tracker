import { db } from '../../database/db';
import { createId } from '../../../shared/utils/id';
import {
  DEFAULT_AI_SETTINGS,
  type AiSettings,
  type FeedbackAction,
  type PreferenceSnapshot,
  type RecommendationFeedback,
} from '../types/discovery';

const SETTINGS_KEY = 'ai:settings';
const PENDING_QUERY_KEY = 'ai:pendingQuery';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function nowIso(): string {
  return new Date().toISOString();
}

export const discoveryRepository = {
  async getSettings(): Promise<AiSettings> {
    const row = await db.meta.get(SETTINGS_KEY);
    if (!row) return { ...DEFAULT_AI_SETTINGS };
    try {
      return { ...DEFAULT_AI_SETTINGS, ...(JSON.parse(row.value) as Partial<AiSettings>) };
    } catch {
      return { ...DEFAULT_AI_SETTINGS };
    }
  },

  async saveSettings(settings: AiSettings): Promise<void> {
    await db.meta.put({ key: SETTINGS_KEY, value: JSON.stringify(settings) });
  },

  async getPendingQuery(): Promise<{ query: string; anchorBookIds: string[] } | null> {
    const row = await db.meta.get(PENDING_QUERY_KEY);
    if (!row) return null;
    try {
      const parsed = JSON.parse(row.value) as { query?: unknown; anchorBookIds?: unknown };
      return {
        query: typeof parsed.query === 'string' ? parsed.query : '',
        anchorBookIds: Array.isArray(parsed.anchorBookIds)
          ? parsed.anchorBookIds.filter((id): id is string => typeof id === 'string')
          : [],
      };
    } catch {
      return null;
    }
  },

  async savePendingQuery(query: string, anchorBookIds: string[]): Promise<void> {
    await db.meta.put({ key: PENDING_QUERY_KEY, value: JSON.stringify({ query, anchorBookIds }) });
  },

  async getCache<T>(key: string): Promise<T | null> {
    const row = await db.aiCache.get(key);
    if (!row || new Date(row.expiresAt).getTime() < Date.now()) return null;
    try {
      return JSON.parse(row.payload) as T;
    } catch {
      return null;
    }
  },

  async setCache<T>(key: string, payload: T): Promise<void> {
    const ts = nowIso();
    await db.aiCache.put({
      id: key,
      payload: JSON.stringify(payload),
      createdAt: ts,
      expiresAt: new Date(Date.now() + CACHE_TTL_MS).toISOString(),
    });
  },

  async listFeedback(): Promise<RecommendationFeedback[]> {
    const rows = await db.recommendationFeedback.toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async addFeedback(bookId: string, action: FeedbackAction): Promise<RecommendationFeedback> {
    const existing = await db.recommendationFeedback.where('bookId').equals(bookId).first();
    const ts = nowIso();
    const row: RecommendationFeedback = {
      id: existing?.id ?? createId(),
      bookId,
      action,
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.recommendationFeedback.put(row);
    return row;
  },

  async removeFeedback(id: string): Promise<void> {
    const existing = await db.recommendationFeedback.get(id);
    if (!existing || existing.deletedAt) return;
    await db.recommendationFeedback.put({ ...existing, deletedAt: nowIso(), updatedAt: nowIso() });
  },

  async listPreferenceSnapshots(): Promise<PreferenceSnapshot[]> {
    const rows = await db.preferenceSnapshots.orderBy('createdAt').toArray();
    return rows.filter((row) => !row.deletedAt);
  },

  async savePreferenceSnapshot(answers: Record<string, string>): Promise<PreferenceSnapshot> {
    const ts = nowIso();
    const row: PreferenceSnapshot = {
      id: createId(),
      answers,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    };
    await db.preferenceSnapshots.add(row);
    return row;
  },

  async removePreferenceSnapshot(id: string): Promise<void> {
    const existing = await db.preferenceSnapshots.get(id);
    if (!existing || existing.deletedAt) return;
    await db.preferenceSnapshots.put({ ...existing, deletedAt: nowIso(), updatedAt: nowIso() });
  },
};
