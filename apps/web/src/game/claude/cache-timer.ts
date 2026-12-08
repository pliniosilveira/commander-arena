/**
 * The cache timer of a game against Claude: how long the player has before Claude's prompt cache may expire, and what
 * that costs. Anthropic keeps the part of a prompt marked for caching (the rules of the planner, the decklists, the
 * cards seen so far) for five minutes, counted from the start of the last call that wrote or read it; every call
 * that reads it starts the five minutes again. A call after that pays the full write price for it once more, where a
 * read costs a small fraction. Anthropic's documentation gives the five minutes as the cache's lifetime and does not
 * say it ends to the second, and the owner saw the cache read after the timer had run out (issue 846). So the timer
 * counts the time that is sure, and its words say "may"; once that time is over it stays, in red, as "Taking too
 * long". Nothing in the game depends on the timer: it only tells the player what waiting costs.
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
  /** Until the cache may expire; more than 0 while counting, 0 once `overdue`. */
  readonly remainingMs: number;
  readonly costUsd: number;
  /**
   * The five minutes are over: Claude's last call started that long ago, so every cache it kept may be gone. The
   * timer stays, in red, and says only that the player is taking too long (the owner's request: the same warning
   * will serve a table of people, where nobody likes a slow turn); the tooltip explains the cache.
   */
  readonly overdue: boolean;
}

/**
 * The timer to show at `now`, or null.
 *
 * Counting: the cache that costs the most to refresh among those whose last call started at least
 * `CACHE_TIMER_AFTER_MS` ago and that have not expired.
 *
 * Overdue: when the latest call of all started `CACHE_TTL_MS` ago or more, the player has waited out every cache's
 * five minutes. Its cost is that of the caches that were alive when that call started (the ones this wait let go);
 * one that had already expired before it, such as the cache of a role asked once long ago, is not the player's doing
 * and never makes the timer overdue on its own.
 */
export function cacheTimer(caches: Caches, now: number): CacheTimer | null {
  const live = Object.entries(caches).filter(([, c]) => c.tokens > 0);
  if (live.length === 0) return null;
  const latest = Math.max(...live.map(([, c]) => c.at));
  if (now - latest >= CACHE_TTL_MS) {
    let model = '';
    let top = -1;
    let costUsd = 0;
    for (const [m, c] of live) {
      if (latest - c.at >= CACHE_TTL_MS) continue;
      const cost = refreshCostUsd(m, c.tokens);
      costUsd += cost;
      if (cost > top) {
        top = cost;
        model = m;
      }
    }
    return { model, remainingMs: 0, costUsd, overdue: true };
  }
  let best: CacheTimer | null = null;
  for (const [model, cache] of live) {
    const age = now - cache.at;
    if (age < CACHE_TIMER_AFTER_MS || age >= CACHE_TTL_MS) continue;
    const costUsd = refreshCostUsd(model, cache.tokens);
    if (best === null || costUsd > best.costUsd) {
      best = { model, remainingMs: CACHE_TTL_MS - age, costUsd, overdue: false };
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

/** What the timer says on screen once it is overdue: nothing of Claude or the cache, only the wait. */
export const OVERDUE_LABEL = 'Taking too long';

/** The tooltip: what the timer counts, what it may cost when it runs out, and that nothing else happens. */
export function timerDetail(timer: CacheTimer): string {
  if (timer.overdue) {
    return `You have taken more than 5 minutes since Claude's last call. Anthropic promises Claude's cache only for those 5 minutes, so it may be gone, and Claude's next call would write it again, which costs real money on your API key: ${costWords(timer.costUsd)}. Nothing else happens in the game.`;
  }
  return `Anthropic keeps Claude's cache for 5 minutes from the start of Claude's last call. It may last longer, but nothing promises it. If it is gone, Claude's next call writes it again, which costs real money on your API key: ${costWords(timer.costUsd)}. Nothing else happens when the timer runs out.`;
}
