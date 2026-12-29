import { defineStore } from 'pinia';
import { discoveryService } from '../services/discovery.service';
import type {
  AiSettings,
  DiscoveredBook,
  FeedbackAction,
  PreferenceSnapshot,
  RecommendationResult,
  SemanticSearchResult,
} from '../types/discovery';

async function withError<T>(
  setError: (message: string | null) => void,
  action: () => Promise<T>,
  fallback: string,
): Promise<T | undefined> {
  try {
    return await action();
  } catch (error) {
    setError(error instanceof Error ? error.message : fallback);
    console.error('[discovery] action failed', error);
    return undefined;
  }
}

interface DiscoveryState {
  settings: AiSettings;
  semanticQuery: string;
  anchorBookIds: string[];
  semanticResult: SemanticSearchResult | null;
  recommendations: RecommendationResult | null;
  feedback: Array<{ bookId: string; action: FeedbackAction }>;
  snapshots: PreferenceSnapshot[];
  notice: string | null;
  error: string | null;
  isLoading: boolean;
  isInitialized: boolean;
}

export const useDiscoveryStore = defineStore('discovery', {
  state: (): DiscoveryState => ({
    settings: {
      enabled: true,
      allowJournalNotes: false,
      surveyIntervalDays: 30,
      lastSurveyAt: null,
      mutedSignals: [],
    },
    semanticQuery: '',
    anchorBookIds: [],
    semanticResult: null,
    recommendations: null,
    feedback: [],
    snapshots: [],
    notice: null,
    error: null,
    isLoading: false,
    isInitialized: false,
  }),

  actions: {
    async load() {
      this.isLoading = true;
      this.error = null;
      try {
        const [settings, feedback, snapshots, cached, pending] = await Promise.all([
          discoveryService.getSettings(),
          discoveryService.listFeedback(),
          discoveryService.listPreferenceSnapshots(),
          discoveryService.getCachedRecommendations(),
          discoveryService.getPendingQuery(),
        ]);
        this.settings = settings;
        this.feedback = feedback.map((f) => ({ bookId: f.bookId, action: f.action }));
        this.snapshots = snapshots;
        this.recommendations = cached;
        if (pending && (pending.query || pending.anchorBookIds.length > 0)) {
          this.semanticQuery = pending.query;
          this.anchorBookIds = pending.anchorBookIds;
          if (!this.semanticResult) {
            this.notice = 'Сохранённый запрос восстановлен локально: его можно повторить в любой момент.';
          }
        }
        this.isInitialized = true;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось загрузить настройки рекомендаций.';
      } finally {
        this.isLoading = false;
      }
    },

    async search(query?: string) {
      const q = (query ?? this.semanticQuery).trim();
      if (!q && this.anchorBookIds.length === 0) return;
      this.semanticQuery = q;
      this.isLoading = true;
      this.error = null;
      this.notice = null;
      try {
        await discoveryService.savePendingQuery(q, this.anchorBookIds);
        const outcome = await discoveryService.runSemanticSearch(q, this.anchorBookIds);
        this.semanticResult = outcome.result;
        this.notice = outcome.notice ?? null;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось выполнить поиск.';
      } finally {
        this.isLoading = false;
      }
    },

    async refreshRecommendations() {
      this.isLoading = true;
      this.error = null;
      this.notice = null;
      try {
        const outcome = await discoveryService.runRecommendations();
        this.recommendations = outcome.result;
        this.notice = outcome.notice ?? null;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Не удалось обновить рекомендации.';
      } finally {
        this.isLoading = false;
      }
    },

    setAnchor(bookId: string) {
      this.anchorBookIds = this.anchorBookIds.includes(bookId)
        ? this.anchorBookIds.filter((id) => id !== bookId)
        : [...this.anchorBookIds, bookId].slice(0, 5);
    },

    async giveFeedback(bookId: string, action: FeedbackAction) {
      await withError(
        (message) => { this.error = message; },
        async () => {
          this.error = null;
          await discoveryService.submitFeedback(bookId, action);
          this.feedback = [
            ...this.feedback.filter((f) => f.bookId !== bookId),
            { bookId, action },
          ];
          if (this.recommendations) {
            this.recommendations = {
              ...this.recommendations,
              items: this.recommendations.items.filter((i: DiscoveredBook) => i.bookId !== bookId),
            };
          }
          if (this.semanticResult) {
            this.semanticResult = {
              ...this.semanticResult,
              items: this.semanticResult.items.filter((i: DiscoveredBook) => i.bookId !== bookId),
            };
          }
        },
        'Не удалось сохранить отзыв о рекомендации.',
      );
    },

    async updateSettings(patch: Partial<AiSettings>) {
      return withError(
        (message) => { this.error = message; },
        async () => {
          this.error = null;
          const next = await discoveryService.updateSettings(patch);
          this.settings = next;
          return next;
        },
        'Не удалось сохранить настройки персонализации.',
      );
    },

    async savePreferences(answers: Record<string, string>) {
      return withError(
        (message) => { this.error = message; },
        async () => {
          this.error = null;
          const snapshot = await discoveryService.savePreferences(answers);
          this.snapshots = [...this.snapshots, snapshot];
          this.settings.lastSurveyAt = snapshot.createdAt;
          return snapshot;
        },
        'Не удалось сохранить снимок предпочтений.',
      );
    },

    async removeSnapshot(id: string) {
      await withError(
        (message) => { this.error = message; },
        async () => {
          this.error = null;
          await discoveryService.removePreferenceSnapshot(id);
          this.snapshots = this.snapshots.filter((s) => s.id !== id);
        },
        'Не удалось удалить снимок предпочтений.',
      );
    },
  },
});
