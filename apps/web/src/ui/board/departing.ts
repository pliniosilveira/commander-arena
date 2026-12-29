/**
 * The permanents that just left the battlefield while their death or exile is still on screen. The effects no longer pause the
 * game, so the board keeps each one's slot until its animation ends and no other card slides into it (`heldRow`).
 */
import { useSyncExternalStore } from 'react';

const NONE: ReadonlySet<string> = new Set();
let current: ReadonlySet<string> = NONE;
const timers = new Set<ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

function set(next: ReadonlySet<string>): void {
  current = next;
  for (const listener of listeners) listener();
}

/** Keeps the slot of `id` for `ms` milliseconds. */
export function holdSlot(id: string, ms: number): void {
  set(new Set(current).add(id));
  const timer = setTimeout(() => {
    timers.delete(timer);
    const next = new Set(current);
    next.delete(id);
    set(next);
  }, ms);
  timers.add(timer);
}

/** Frees the slots of the cards in `present`: one that came back (a cancelled cost) must not stay hidden. */
export function releaseSlots(present: readonly { readonly id: string }[]): void {
  const back = present.filter((o) => current.has(o.id));
  if (back.length === 0) return;
  const next = new Set(current);
  for (const o of back) next.delete(o.id);
  set(next);
}

/** Frees every slot at once (a new game, the menu, the effects switched off). */
export function clearSlots(): void {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
  if (current.size > 0) set(NONE);
}

export const departingNow = (): ReadonlySet<string> => current;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDeparting(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, departingNow, () => NONE);
}

/**
 * What a row draws: `current`, except while one of the cards it drew last (`previous`) is still departing. Then the departed card
 * keeps its place (drawn hidden under its ghost) and newcomers wait, so nothing moves into the place or pushes the others.
 */
export function heldRow<T extends { readonly id: string }>(
  previous: readonly T[],
  now: readonly T[],
  departing: ReadonlySet<string>,
): readonly T[] {
  const byId = new Map(now.map((o) => [o.id, o]));
  if (!previous.some((o) => departing.has(o.id) && !byId.has(o.id))) return now;
  return previous.flatMap((o) => {
    const fresh = byId.get(o.id);
    if (fresh !== undefined) return [fresh];
    return departing.has(o.id) ? [o] : [];
  });
}
