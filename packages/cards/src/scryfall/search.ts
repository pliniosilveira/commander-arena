/**
 * Card search for the deck builder (issue 1174): one page of `GET /cards/search` (Scryfall's full-text search syntax),
 * one card per Oracle text (`unique=cards`), most popular in Commander first (`order=edhrec`, Scryfall's EDHREC rank).
 *
 * The builder always narrows a search to the deck's color identity and to Commander-legal cards, whatever query Claude
 * wrote, so a search can never offer a card the deck cannot hold (CR 903.4, 903.5c). The request goes through the
 * shared queue, which spaces `/cards/search` calls (SPEC 6.2). Never throws: trouble comes back as `failure`.
 */

import { z } from 'zod';
import type { ColorLetter, StoredCard } from '../types';
import type { CardCache } from './cache';
import type { ScryfallClientOptions } from './client';
import type { RequestQueue } from './queue';
import { createRequestQueue } from './queue';
import { cacheKeys } from './resolve';
import { parseStoredCard, scryfallErrorSchema } from './schema';

const API = 'https://api.scryfall.com';

/** Scryfall pages hold at most 175 cards. */
export const SEARCH_PAGE_SIZE = 175;

/** The longest query the builder sends; Scryfall's own limit is higher, a longer one is a mistake. */
export const MAX_QUERY_LENGTH = 500;

export interface SearchOptions {
  /** The deck's color identity: only cards inside it are returned. Empty: colorless cards only. */
  readonly identity: readonly ColorLetter[];
  /** 1-based. Default 1. */
  readonly page?: number;
}

export interface SearchResult {
  readonly cards: StoredCard[];
  /** The number of cards the query matches, over all pages. */
  readonly total: number;
  readonly hasMore: boolean;
  /** Why the search could not be done; absent on success, a search with no match included. */
  readonly failure?: string;
}

const searchPageSchema = z.object({
  data: z.array(z.unknown()).catch([]),
  total_cards: z.number().catch(0),
  has_more: z.boolean().catch(false),
});

/** `id<=` takes the colors in any order; `c` stands for colorless. */
export function identityFilter(identity: readonly ColorLetter[]): string {
  return `id<=${identity.length === 0 ? 'c' : identity.join('').toLowerCase()}`;
}

/** The query sent: the caller's, inside parentheses, narrowed to the identity and to cards legal in Commander. */
export function narrowedQuery(query: string, identity: readonly ColorLetter[]): string {
  const own = query.trim();
  return `${own.length > 0 ? `(${own}) ` : ''}${identityFilter(identity)} f:commander`;
}

export interface SearchDeps {
  readonly queue: RequestQueue;
  readonly cache: CardCache | undefined;
  readonly now: () => number;
}

export async function searchCards(
  deps: SearchDeps,
  query: string,
  options: SearchOptions,
): Promise<SearchResult> {
  if (query.length > MAX_QUERY_LENGTH) {
    return {
      cards: [],
      total: 0,
      hasMore: false,
      failure: `the query is longer than ${MAX_QUERY_LENGTH} characters`,
    };
  }
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const params = new URLSearchParams({
    q: narrowedQuery(query, options.identity),
    order: 'edhrec',
    unique: 'cards',
    page: String(page),
  });
  const outcome = await deps.queue.request({ url: `${API}/cards/search?${params.toString()}` });
  if (outcome.kind === 'failure') {
    return { cards: [], total: 0, hasMore: false, failure: outcome.message };
  }
  if (outcome.status === 404) {
    // Scryfall answers a search with no match with 404 and an error object of code `not_found`.
    return { cards: [], total: 0, hasMore: false };
  }
  if (!outcome.ok) {
    const error = scryfallErrorSchema.safeParse(outcome.json);
    const details = error.success ? error.data.details : undefined;
    return {
      cards: [],
      total: 0,
      hasMore: false,
      failure: details ? `HTTP ${outcome.status}: ${details}` : `HTTP ${outcome.status}`,
    };
  }
  const body = searchPageSchema.parse(outcome.json ?? {});
  const fetchedAt = deps.now();
  const cards: StoredCard[] = [];
  for (const raw of body.data) {
    const card = parseStoredCard(raw, fetchedAt).card;
    if (card === null) continue;
    cards.push(card);
    if (deps.cache) {
      try {
        for (const key of cacheKeys(card)) await deps.cache.put(key, card);
      } catch {
        // A broken cache never loses a search result.
      }
    }
  }
  return { cards, total: body.total_cards, hasMore: body.has_more };
}

/** The deck builder's search, apart from the import's `ScryfallClient`; pass the same `queue` to share its spacing. */
export interface CardSearch {
  search(query: string, options: SearchOptions): Promise<SearchResult>;
}

export function createCardSearch(options: ScryfallClientOptions): CardSearch {
  const queue =
    options.queue ??
    createRequestQueue({
      fetch: options.fetch,
      now: options.now,
      sleep: options.sleep,
      userAgent: options.userAgent,
    });
  return {
    search: (query, searchOptions) =>
      searchCards({ queue, cache: options.cache, now: options.now }, query, searchOptions),
  };
}
