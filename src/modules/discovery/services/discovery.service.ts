import { db } from '../../database/db';
import { discoveryRepository } from '../repositories/discovery.repository';
import {
  buildLocalRecommendations,
  buildLocalSemanticSearch,
} from './localDiscovery';
import {
  isAiEndpointConfigured,
  serverAiProvider,
  toAnchor,
  type AiProvider,
  type RecommendationContext,
  type SemanticSearchContext,
} from '../providers/aiProvider';
import {
  PREFERENCE_QUESTIONS,
  type AiSettings,
  type DiscoveredBook,
  type FeedbackAction,
  type PreferenceSnapshot,
  type RecommendationResult,
  type SemanticSearchResult,
} from '../types/discovery';

const LATEST_RECOMMENDATIONS_KEY = 'recommendations:latest';

export interface DiscoveryOutcome<T> {
  result: T;
  notice?: string;
  fromCache?: boolean;
}

function stableHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
}

async function loadDiscoveryData() {
  const [books, ratings, criteria, feedback, snapshots, settings] = await Promise.all([
    db.books.toArray(),
    db.criterionRatings.toArray(),
    db.ratingCriteria.toArray(),
    discoveryRepository.listFeedback(),
    discoveryRepository.listPreferenceSnapshots(),
    discoveryRepository.getSettings(),
  ]);
  return {
    books: books.filter((b) => !b.deletedAt),
    ratings,
    criteria: criteria.filter((c) => !c.deletedAt),
    feedback,
    snapshots,
    settings,
  };
}

/** Cross-checks untrusted external bookId references against durable library rows. */
async function verifyDiscoveredBooks(items: DiscoveredBook[]): Promise<DiscoveredBook[]> {
  const bookIds = items.map((i) => i.bookId).filter((id): id is string => Boolean(id));
  const existing = bookIds.length
    ? new Set((await db.books.bulkGet(bookIds)).filter((b) => b && !b.deletedAt).map((b) => b!.id))
    : new Set<string>();
  return items.filter(
    (item) =>
      !item.bookId ||
      existing.has(item.bookId) ||
      (item.external && Boolean(item.external.title && item.external.source)),
  );
}

export const discoveryService = {
  async getSettings(): Promise<AiSettings> {
    return discoveryRepository.getSettings();
  },

  async updateSettings(patch: Partial<AiSettings>): Promise<AiSettings> {
    const current = await discoveryRepository.getSettings();
    const next = { ...current, ...patch };
    await discoveryRepository.saveSettings(next);
    return next;
  },

  async getCachedRecommendations(): Promise<RecommendationResult | null> {
    return discoveryRepository.getCache<RecommendationResult>(LATEST_RECOMMENDATIONS_KEY);
  },

  async runSemanticSearch(
    query: string,
    anchorBookIds: string[] = [],
    provider: AiProvider = serverAiProvider,
  ): Promise<DiscoveryOutcome<SemanticSearchResult>> {
    const data = await loadDiscoveryData();
    const cacheKey = `semantic:${stableHash(JSON.stringify({ query, anchorBookIds, consent: data.settings.allowJournalNotes }))}`;
    const cached = await discoveryRepository.getCache<SemanticSearchResult>(cacheKey);
    if (cached) return { result: cached, fromCache: true };

    const anchors = data.books.filter((b) => anchorBookIds.includes(b.id));
    const local = buildLocalSemanticSearch({
      query,
      anchorBookIds,
      books: data.books,
      feedback: data.feedback,
      allowNotes: data.settings.allowJournalNotes,
    });
    const notice = isAiEndpointConfigured()
      ? undefined
      : 'Серверный AI-слой не подключён: показан локальный поиск по вашей библиотеке.';

    if (!isAiEndpointConfigured() || !data.settings.enabled) {
      return { result: local, notice };
    }

    const excludedBookIds = [...data.feedback.filter((f) => f.action !== 'want_to_read').map((f) => f.bookId)];
    const context: SemanticSearchContext = {
      query,
      anchors: anchors.slice(0, 8).map(toAnchor),
      excludedBookIds,
      avoidSpoilers: true,
      notesConsent: data.settings.allowJournalNotes,
    };

    try {
      const ai = await provider.semanticSearch(context);
      if (ai) {
        ai.items = await verifyDiscoveredBooks(ai.items);
        await discoveryRepository.setCache(cacheKey, ai);
        return { result: ai, notice: undefined };
      }
    } catch (error) {
      console.warn('[discovery] semantic AI provider unavailable', error instanceof Error ? error.name : error);
    }

    return {
      result: local,
      notice: 'AI-сервис сейчас недоступен; показан локальный поиск по библиотеке. Запрос сохранён в кеше.',
    };
  },

  async runRecommendations(provider: AiProvider = serverAiProvider): Promise<DiscoveryOutcome<RecommendationResult>> {
    const data = await loadDiscoveryData();
    const signature = stableHash(
      JSON.stringify({
        books: data.books.map((b) => `${b.id}:${b.updatedAt}:${b.status}:${b.favorite}`),
        ratings: data.ratings.map((r) => `${r.bookId}:${r.criterionId}:${r.value}`),
        feedback: data.feedback.map((f) => `${f.bookId}:${f.action}`),
        snapshots: data.snapshots.map((s) => `${s.id}:${s.createdAt}`),
        settings: {
          enabled: data.settings.enabled,
          allowJournalNotes: data.settings.allowJournalNotes,
          mutedSignals: data.settings.mutedSignals,
        },
      }),
    );
    const cacheKey = `recommendations:${signature}`;
    const cached = await discoveryRepository.getCache<RecommendationResult>(cacheKey);
    if (cached) {
      await discoveryRepository.setCache(LATEST_RECOMMENDATIONS_KEY, cached);
      return { result: cached, fromCache: true };
    }

    const local = buildLocalRecommendations({
      books: data.books,
      ratings: data.ratings,
      criteria: data.criteria,
      feedback: data.feedback,
      snapshots: data.snapshots,
      mutedSignals: data.settings.mutedSignals,
    });
    await discoveryRepository.setCache(LATEST_RECOMMENDATIONS_KEY, local);

    if (!isAiEndpointConfigured() || !data.settings.enabled) {
      return {
        result: local,
        notice: isAiEndpointConfigured()
          ? 'Персональные рекомендации отключены в настройках: показана локальная эвристика.'
          : 'Серверный AI-слой не подключён: показаны прозрачные локальные рекомендации по вашей библиотеке.',
      };
    }

    const bookById = new Map(data.books.map((b) => [b.id, b]));
    const scores = new Map<string, number>();
    const criteriaById = new Map(data.criteria.map((c) => [c.id, c]));
    for (const rating of data.ratings) {
      const criterion = criteriaById.get(rating.criterionId);
      if (!criterion || criterion.max <= criterion.min) continue;
      const norm = (rating.value - criterion.min) / (criterion.max - criterion.min);
      scores.set(rating.bookId, (scores.get(rating.bookId) ?? 0) + norm);
    }
    const positiveBooks = data.books.filter((b) => b.favorite || (scores.get(b.id) ?? 0) >= 3.5);
    const criterionScores = data.criteria.map((c) => ({
      criterion: c.name,
      score:
        data.ratings
          .filter((r) => r.criterionId === c.id)
          .reduce((sum, r) => sum + r.value, 0) /
        Math.max(1, data.ratings.filter((r) => r.criterionId === c.id).length),
    })).filter((c) => Number.isFinite(c.score));

    const context: RecommendationContext = {
      positiveBooks: positiveBooks.slice(0, 20).map(toAnchor),
      criterionScores: criterionScores.slice(0, 15),
      preferences: data.snapshots.at(-1)?.answers ?? {},
      feedback: data.feedback.map((f) => ({
        title: bookById.get(f.bookId)?.title ?? f.bookId,
        action: f.action,
      })),
      excludeBookIds: data.feedback.filter((f) => f.action !== 'want_to_read').map((f) => f.bookId),
      notesConsent: data.settings.allowJournalNotes,
    };

    try {
      const ai = await provider.recommendations(context);
      if (ai) {
        ai.items = await verifyDiscoveredBooks(ai.items);
        await discoveryRepository.setCache(cacheKey, ai);
        await discoveryRepository.setCache(LATEST_RECOMMENDATIONS_KEY, ai);
        return { result: ai, notice: undefined };
      }
    } catch (error) {
      console.warn('[discovery] recommendation AI provider unavailable', error instanceof Error ? error.name : error);
    }

    return {
      result: local,
      notice: 'AI-сервис сейчас недоступен; показаны сохранённые локальные рекомендации. Ранее загруженные результаты доступны офлайн.',
    };
  },

  async submitFeedback(bookId: string, action: FeedbackAction): Promise<void> {
    await discoveryRepository.addFeedback(bookId, action);
  },

  async listFeedback() {
    return discoveryRepository.listFeedback();
  },

  async listPreferenceSnapshots(): Promise<PreferenceSnapshot[]> {
    return discoveryRepository.listPreferenceSnapshots();
  },

  async savePreferences(answers: Record<string, string>): Promise<PreferenceSnapshot> {
    const snapshot = await discoveryRepository.savePreferenceSnapshot(answers);
    await this.updateSettings({ lastSurveyAt: new Date().toISOString() });
    return snapshot;
  },

  async removePreferenceSnapshot(id: string): Promise<void> {
    await discoveryRepository.removePreferenceSnapshot(id);
  },

  async shouldShowSurvey(): Promise<boolean> {
    const settings = await discoveryRepository.getSettings();
    if (settings.surveyIntervalDays <= 0) return false;
    if (!settings.lastSurveyAt) return true;
    const days = (Date.now() - new Date(settings.lastSurveyAt).getTime()) / (24 * 60 * 60 * 1000);
    return days >= settings.surveyIntervalDays;
  },

  selectSurveyQuestions(snapshots: PreferenceSnapshot[]): typeof PREFERENCE_QUESTIONS {
    const answered = new Set<string>();
    for (const snapshot of snapshots) {
      for (const [id, value] of Object.entries(snapshot.answers)) {
        if (value && value !== 'не знаю' && value !== 'без разницы') answered.add(id);
      }
    }
    const unknown = PREFERENCE_QUESTIONS.filter((q) => !answered.has(q.id));
    return (unknown.length > 0 ? unknown : PREFERENCE_QUESTIONS).slice(0, 3);
  },
};
