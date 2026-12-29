import type { Book } from '../../library/types/book';
import type { BookCriterionRating, RatingCriterion } from '../../rating-system/types/rating';
import type {
  DiscoveredBook,
  PreferenceSnapshot,
  RecommendationFeedback,
  RecommendationResult,
  SemanticSearchResult,
} from '../types/discovery';

const STOPWORDS = new Set([
  'и', 'в', 'на', 'с', 'по', 'для', 'или', 'но', 'что', 'как', 'это', 'не', 'а', 'тот', 'та',
  'те', 'его', 'её', 'их', 'у', 'из', 'от', 'до', 'за', 'про', 'о', 'об', 'мне', 'хочу',
  'найди', 'посоветуй', 'что-нибудь', 'книгу', 'книги', 'похоже', 'похожая', 'что-то',
]);

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

function normalizedScore(books: Book[], ratings: BookCriterionRating[], criteria: RatingCriterion[]) {
  const criteriaById = new Map(criteria.filter((c) => !c.deletedAt).map((c) => [c.id, c]));
  const byBook = new Map<string, BookCriterionRating[]>();
  for (const rating of ratings) {
    if (rating.deletedAt) continue;
    const list = byBook.get(rating.bookId) ?? [];
    list.push(rating);
    byBook.set(rating.bookId, list);
  }
  const scoreMap = new Map<string, number>();
  for (const book of books) {
    let weighted = 0;
    let totalWeight = 0;
    for (const rating of byBook.get(book.id) ?? []) {
      const criterion = criteriaById.get(rating.criterionId);
      if (!criterion || criterion.max <= criterion.min) continue;
      const norm = (rating.value - criterion.min) / (criterion.max - criterion.min);
      weighted += Math.max(0, Math.min(1, norm)) * Math.max(0.1, criterion.weight);
      totalWeight += Math.max(0.1, criterion.weight);
    }
    if (totalWeight > 0) scoreMap.set(book.id, (weighted / totalWeight) * 10);
  }
  return scoreMap;
}

function feedbackExcluded(feedback: RecommendationFeedback[]) {
  const excluded = new Set<string>();
  for (const item of feedback) {
    if (item.action !== 'want_to_read') excluded.add(item.bookId);
  }
  return excluded;
}

/** Matches plain muted terms (and legacy genre:/tag: prefixes) against book metadata. */
function isMuted(book: Book, muted: Set<string>): boolean {
  if (muted.size === 0) return false;
  const terms = [...muted]
    .map((entry) => entry.trim().toLowerCase().replace(/^(genre|tag):/, ''))
    .filter(Boolean);
  if (terms.length === 0) return false;
  const values = [book.title, ...(book.genres ?? []), ...(book.tags ?? [])].map((v) =>
    v.toLowerCase(),
  );
  return terms.some((term) => values.some((v) => v.includes(term)));
}

function confidenceFor(score: number): DiscoveredBook['confidence'] {
  if (score >= 5) return 'high';
  if (score >= 2.5) return 'medium';
  return 'low';
}

export interface LocalRecommendationInput {
  books: Book[];
  ratings: BookCriterionRating[];
  criteria: RatingCriterion[];
  feedback: RecommendationFeedback[];
  snapshots: PreferenceSnapshot[];
  mutedSignals: string[];
  limit?: number;
}

/** Transparent on-device heuristics. Only suggests books already in the local library. */
export function buildLocalRecommendations(input: LocalRecommendationInput): RecommendationResult {
  const { books, ratings, criteria, feedback, snapshots, mutedSignals } = input;
  const limit = input.limit ?? 12;
  const scores = normalizedScore(books, ratings, criteria);
  const excluded = feedbackExcluded(feedback);
  const muted = new Set(mutedSignals.map((s) => s.toLowerCase()));

  // Positive signals only: explicit favorite or a real positive weighted rating (>= 6.5/10).
  const positive = books.filter((b) => b.favorite || (scores.get(b.id) ?? 0) >= 6.5);
  const positiveGenres = new Map<string, number>();
  const positiveTags = new Map<string, number>();
  const positiveAuthors = new Set<string>();
  const positiveSeries = new Set<string>();
  for (const book of positive) {
    positiveAuthors.add(book.author.toLowerCase());
    if (book.series) positiveSeries.add(book.series.toLowerCase());
    for (const genre of book.genres ?? []) {
      if (!muted.has(`genre:${genre.toLowerCase()}`)) {
        positiveGenres.set(genre.toLowerCase(), (positiveGenres.get(genre.toLowerCase()) ?? 0) + 1);
      }
    }
    for (const tag of book.tags ?? []) {
      if (!muted.has(`tag:${tag.toLowerCase()}`)) {
        positiveTags.set(tag.toLowerCase(), (positiveTags.get(tag.toLowerCase()) ?? 0) + 1);
      }
    }
  }

  const latestPrefs = snapshots.at(-1)?.answers ?? {};
  const preferredGenres = (latestPrefs.favorite_genres ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && s !== 'не знаю' && s !== 'без разницы');
  const avoidedGenres = (latestPrefs.avoid_genres ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && s !== 'нет ограничений' && s !== 'не знаю');

  const pool = books.filter(
    (b) =>
      !excluded.has(b.id) &&
      b.status !== 'dropped' &&
      !positive.some((p) => p.id === b.id) &&
      !isMuted(b, muted),
  );

  const items: DiscoveredBook[] = [];
  for (const book of pool) {
    const signals: string[] = [];
    let score = 0;
    const genres = (book.genres ?? []).map((g) => g.toLowerCase());
    const tags = (book.tags ?? []).map((t) => t.toLowerCase());

    for (const genre of new Set(genres)) {
      if (avoidedGenres.includes(genre) || muted.has(`genre:${genre}`)) continue;
      if (positiveGenres.has(genre)) {
        score += 2;
        signals.push(`жанр «${genre}» совпадает с понравившимися книгами`);
      }
      if (preferredGenres.includes(genre)) {
        score += 1.5;
        signals.push(`жанр «${genre}» отмечен в ваших предпочтениях`);
      }
    }
    for (const tag of new Set(tags)) {
      if (positiveTags.has(tag)) {
        score += 1;
        signals.push(`тема «${tag}»`);
      }
    }
    if (book.series && positiveSeries.has(book.series.toLowerCase())) {
      score += 4;
      signals.push(`следующая книга серии «${book.series}»`);
    }
    if (positiveAuthors.has(book.author.toLowerCase())) {
      score += 2;
      signals.push(`автор ${book.author}`);
    }
    if (book.favorite) {
      score += 1;
      signals.push('в избранном');
    }
    if (book.status === 'want_to_read' || book.status === 'reading') {
      score += 0.5;
    }

    if (score <= 0 || signals.length === 0) continue;
    items.push({
      bookId: book.id,
      reason: `Локальная эвристика: ${signals.slice(0, 3).join('; ')}.`,
      matchedSignals: signals.slice(0, 6),
      confidence: confidenceFor(score),
    });
  }

  items.sort((a, b) => {
    const sa = a.matchedSignals.length * 2 + (a.confidence === 'high' ? 2 : 0);
    const sb = b.matchedSignals.length * 2 + (b.confidence === 'high' ? 2 : 0);
    return sb - sa;
  });

  const ts = new Date().toISOString();
  return {
    items: items.slice(0, limit),
    source: 'local_heuristic',
    obtainedAt: ts,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

export interface LocalSemanticInput {
  query: string;
  anchorBookIds: string[];
  books: Book[];
  feedback: RecommendationFeedback[];
  allowNotes: boolean;
  mutedSignals?: string[];
  limit?: number;
}

/** Local lexical ranking over library books; never invents titles or authors. */
export function buildLocalSemanticSearch(input: LocalSemanticInput): SemanticSearchResult {
  const { query, anchorBookIds, books, feedback, allowNotes } = input;
  const limit = input.limit ?? 15;
  const excluded = feedbackExcluded(feedback);
  const muted = new Set((input.mutedSignals ?? []).map((s) => s.toLowerCase()));
  const anchors = books.filter((b) => anchorBookIds.includes(b.id));

  const queryTerms = new Set(tokens(query));
  const hasQueryTerms = queryTerms.size > 0;
  for (const anchor of anchors) {
    for (const term of tokens(
      `${anchor.genres.join(' ')} ${anchor.tags.join(' ')} ${anchor.series ?? ''}`,
    )) {
      queryTerms.add(term);
    }
  }

  const items: DiscoveredBook[] = [];
  for (const book of books) {
    if (excluded.has(book.id) || isMuted(book, muted)) continue;
    // With anchors only (no text query), suggest similar books rather than the anchors themselves.
    if (!hasQueryTerms && anchorBookIds.includes(book.id)) continue;
    const text = `${book.title} ${book.author} ${book.genres.join(' ')} ${book.tags.join(' ')} ${book.series ?? ''} ${allowNotes ? (book.notes ?? '') : ''}`;
    const bookTerms = new Set(tokens(text));
    const matched = [...queryTerms].filter((t) => bookTerms.has(t));
    if (matched.length === 0) continue;
    const signals: string[] = [];
    if (matched.some((t) => book.genres.some((g) => g.toLowerCase().includes(t)))) {
      signals.push('совпадение по жанру');
    }
    if (matched.some((t) => book.tags.some((tag) => tag.toLowerCase().includes(t)))) {
      signals.push('совпадение по тегам');
    }
    if (matched.some((t) => book.title.toLowerCase().includes(t))) {
      signals.push('совпадение в названии');
    }
    if (matched.some((t) => book.author.toLowerCase().includes(t))) {
      signals.push('совпадение по автору');
    }
    if (signals.length === 0) signals.push('совпадение по ключевым словам');
    items.push({
      bookId: book.id,
      reason: `Локальный поиск по библиотеке: ${signals.join(', ')} (${matched.slice(0, 5).join(', ')}).`,
      matchedSignals: signals,
      confidence: confidenceFor(matched.length),
    });
  }

  items.sort((a, b) => b.matchedSignals.length - a.matchedSignals.length);
  return {
    items: items.slice(0, limit),
    source: 'local_heuristic',
    obtainedAt: new Date().toISOString(),
  };
}
