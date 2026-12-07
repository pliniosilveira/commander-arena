/**
 * The cache timer of a game against Claude: how long the player has before Claude's prompt cache expires, and what
 * that costs. Anthropic keeps the part of a prompt marked for caching (the rules of the planner, the decklists, the
 * cards seen so far) for five minutes, counted from the start of the last call that wrote or read it; every call
 * that reads it starts the five minutes again. A call after that pays the full write price for it once more, where a
 * read costs a small fraction. Nothing in the game depends on the timer: it only tells the player what waiting costs.
 * Pure, tested.
 */
import { PRICES } from './prices';

/** The lifetime of a cached prefix (the default of `cache_control: { type: 'ephemeral' }`, which the client uses). */
export const CACHE_TTL_MS = 5 * 60_000;
/** The timer stays hidden for this long after Claude's last call: a player who plays at a normal pace never sees it. */
export const CACHE_TIMER_AFTER_MS = 2 * 60_000;

/** The cached prefix of one model: when the last call that wrote or read it started, and how many tokens it holds. */
export interface CachedPrefix {
  /** Milliseconds, by the session's clock. */
  readonly at: number;
  readonly tokens: number;
}

/** By the model that answered: each model has its own cache. */
export type Caches = Readonly<Record<string, CachedPrefix>>;

/**
 * What letting `tokens` of `model`'s cache expire costs, in dollars: the next call writes them again instead of
 * reading them. 0 for a model without a known price.
 */
export function refreshCostUsd(model: string, tokens: number): number {
  const p = PRICES[model];
  return p === undefined ? 0 : (tokens * (p.cacheWrite - p.cacheRead)) / 1_000_000;
}

export interface CacheTimer {
  readonly model: string;
  /** Until the cache expires; more than 0. */
  readonly remainingMs: number;
  readonly costUsd: number;
}

/**
 * The timer to show at `now`, or null: the cache that costs the most to refresh among those whose last call started
 * at least `CACHE_TIMER_AFTER_MS` ago and that have not expired. An expired cache has no timer: the cost is already
 * owed, and hurrying saves nothing.
 */
export function cacheTimer(caches: Caches, now: number): CacheTimer | null {
  let best: CacheTimer | null = null;
  for (const [model, cache] of Object.entries(caches)) {
    const age = now - cache.at;
    if (cache.tokens <= 0 || age < CACHE_TIMER_AFTER_MS || age >= CACHE_TTL_MS) continue;
    const costUsd = refreshCostUsd(model, cache.tokens);
    if (best === null || costUsd > best.costUsd) {
      best = { model, remainingMs: CACHE_TTL_MS - age, costUsd };
    }
  }
  return best;
}

/** "2:05": minutes and seconds left, the seconds rounded up so the label reaches 0:00 only at the end. */
export function timerClock(remainingMs: number): string {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** "about 2 cents", "about 1 cent", "less than a cent". */
export function costWords(costUsd: number): string {
  const cents = Math.round(costUsd * 100);
  if (cents < 1) return 'less than a cent';
  return `about ${cents} ${cents === 1 ? 'cent' : 'cents'}`;
}

/** The tooltip: what the timer counts, what it costs when it runs out, and that nothing else happens. */
export function timerDetail(timer: CacheTimer): string {
  return `Claude's cache expires 5 minutes after its last call. Refreshing an expired cache costs real money on your API key: ${costWords(timer.costUsd)}. Nothing else happens when the timer runs out.`;
}
