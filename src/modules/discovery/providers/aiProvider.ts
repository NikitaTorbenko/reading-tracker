import { z } from 'zod';
import type { Book } from '../../library/types/book';
import type {
  DiscoveredBook,
  RecommendationResult,
  SemanticSearchResult,
} from '../types/discovery';
import { reportExternalNetworkResult } from '../../../shared/composables/useNetworkStatus';

const discoveredBookSchema = z.object({
  bookId: z.string().uuid().optional(),
  external: z
    .object({
      title: z.string().min(1).max(300),
      author: z.string().min(1).max(200),
      description: z.string().max(1000).optional(),
      source: z.string().min(1).max(100),
      confidence: z.number().min(0).max(1).optional(),
    })
    .optional(),
  reason: z.string().min(1).max(500),
  matchedSignals: z.array(z.string().max(80)).max(12),
  confidence: z.enum(['low', 'medium', 'high']),
});

const semanticResponseSchema = z.object({
  items: z.array(discoveredBookSchema).max(30),
  clarifyingQuestion: z.string().max(240).optional(),
});

const recommendationsResponseSchema = z.object({
  items: z.array(discoveredBookSchema).max(30),
});

export interface SemanticSearchContext {
  query: string;
  /** Minimal structured context only: titles/genres/tags of up to 8 anchor books. */
  anchors: Array<{ title: string; author: string; genres: string[]; tags: string[] }>;
  excludedBookIds: string[];
  avoidSpoilers: boolean;
  notesConsent: boolean;
  /** Included only with explicit consent. */
  journalExcerpt?: string;
}

export interface RecommendationContext {
  /** Minimal structured signals, never the whole library or diary. */
  positiveBooks: Array<{ title: string; author: string; genres: string[]; tags: string[] }>;
  criterionScores: Array<{ criterion: string; score: number }>;
  preferences: Record<string, string>;
  feedback: Array<{ title: string; action: string }>;
  excludeBookIds: string[];
  notesConsent: boolean;
  journalExcerpt?: string;
}

/** Server-side AI abstraction. No API keys or model secrets live in the client bundle. */
export interface AiProvider {
  readonly name: string;
  semanticSearch(context: SemanticSearchContext): Promise<SemanticSearchResult | null>;
  recommendations(context: RecommendationContext): Promise<RecommendationResult | null>;
}

const ENDPOINT = (import.meta.env?.VITE_AI_API_URL as string | undefined)?.replace(/\/+$/, '');

async function postJson<T>(path: string, body: unknown, schema: z.ZodType<T>): Promise<T> {
  if (!ENDPOINT) throw new Error('AI_API_NOT_CONFIGURED');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${ENDPOINT}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (response.status === 404 || response.status === 501) {
      throw new Error('AI_API_NOT_CONFIGURED');
    }
    if (!response.ok) throw new Error(`AI_API_ERROR_${response.status}`);
    // External responses are untrusted and must pass strict validation.
    const parsed = schema.parse(await response.json());
    reportExternalNetworkResult(true);
    return parsed;
  } catch (error) {
    if (error instanceof TypeError || error instanceof DOMException) {
      reportExternalNetworkResult(false);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export const serverAiProvider: AiProvider = {
  name: 'server',
  async semanticSearch(context) {
    const data = await postJson('/semantic-search', context, semanticResponseSchema);
    return {
      items: data.items as DiscoveredBook[],
      clarifyingQuestion: data.clarifyingQuestion,
      source: 'ai_server',
      obtainedAt: new Date().toISOString(),
    };
  },
  async recommendations(context) {
    const data = await postJson('/recommendations', context, recommendationsResponseSchema);
    const ts = new Date().toISOString();
    return {
      items: data.items as DiscoveredBook[],
      source: 'ai_server',
      obtainedAt: ts,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
  },
};

export function isAiEndpointConfigured(): boolean {
  return Boolean(ENDPOINT);
}

export function toAnchor(book: Book) {
  return {
    title: book.title,
    author: book.author,
    genres: book.genres ?? [],
    tags: book.tags ?? [],
  };
}
