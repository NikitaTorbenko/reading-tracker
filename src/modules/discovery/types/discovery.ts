import type { EntityId, SoftDeletable, Timestamped } from '../../../shared/types/entity';

export interface DiscoveredBook {
  /** Present for books already in the local library. */
  bookId?: EntityId;
  /** Present for external candidates returned by a server-side provider. */
  external?: {
    title: string;
    author: string;
    description?: string;
    source: string;
    confidence?: number;
  };
  reason: string;
  matchedSignals: string[];
  confidence: 'low' | 'medium' | 'high';
}

export interface SemanticSearchResult {
  items: DiscoveredBook[];
  clarifyingQuestion?: string;
  source: 'ai_server' | 'local_heuristic';
  obtainedAt: string;
}

export interface RecommendationResult {
  items: DiscoveredBook[];
  source: 'ai_server' | 'local_heuristic';
  obtainedAt: string;
  expiresAt: string;
}

export const FEEDBACK_ACTIONS = [
  'hidden',
  'not_interested',
  'already_read',
  'not_my_genre',
  'want_to_read',
] as const;
export type FeedbackAction = (typeof FEEDBACK_ACTIONS)[number];

export interface RecommendationFeedback extends Timestamped, SoftDeletable {
  id: EntityId;
  bookId: EntityId;
  action: FeedbackAction;
}

export interface PreferenceSnapshot extends Timestamped, SoftDeletable {
  id: EntityId;
  answers: Record<string, string>;
}

export interface AiSettings {
  enabled: boolean;
  allowJournalNotes: boolean;
  surveyIntervalDays: number;
  lastSurveyAt: string | null;
  mutedSignals: string[];
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  enabled: true,
  allowJournalNotes: false,
  surveyIntervalDays: 30,
  lastSurveyAt: null,
  mutedSignals: [],
};

export interface PreferenceQuestion {
  id: string;
  question: string;
  options: readonly string[];
}

export const PREFERENCE_QUESTIONS: PreferenceQuestion[] = [
  {
    id: 'favorite_genres',
    question: 'Какие жанры вам сейчас особенно близки?',
    options: ['Фэнтези', 'Фантастика', 'Детектив', 'Романтика', 'Историческое', 'Не знаю', 'Без разницы'],
  },
  {
    id: 'avoid_genres',
    question: 'Какие жанры лучше не предлагать?',
    options: ['Хоррор', 'Тяжёлая классика', 'Военная проза', 'Нет ограничений', 'Не знаю'],
  },
  {
    id: 'pace',
    question: 'Какой темп чтения предпочитаете?',
    options: ['Медленный и атмосферный', 'Средний', 'Быстрый и динамичный', 'Без разницы'],
  },
  {
    id: 'darkness',
    question: 'Насколько мрачную историю сейчас хочется?',
    options: ['Лёгкая и тёплая', 'Умеренная', 'Мрачная', 'Без разницы'],
  },
  {
    id: 'romance',
    question: 'Как вы относитесь к романтической линии?',
    options: ['Люблю центральную', 'Лёгкий фон', 'Лучше без неё', 'Без разницы'],
  },
  {
    id: 'endings',
    question: 'Какие финалы вам нравятся?',
    options: ['Счастливый', 'Открытый', 'Трагичный, но честный', 'Без разницы'],
  },
];
