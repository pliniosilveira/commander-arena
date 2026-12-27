/**
 * Whether an animation (combat effects, deaths, exiles, dice) is still on screen. The game does not wait for them; the game-over
 * pop-up does, so it never covers the blow that ended the game.
 */
import { useSyncExternalStore } from 'react';

let until = 0;
let busy = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function set(next: boolean): void {
  if (busy === next) return;
  busy = next;
  for (const listener of listeners) listener();
}

/** Ends the wait at once (a new game, the menu, the effects switched off). */
export function clearEffectsBusy(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  until = 0;
  set(false);
}

/** An animation plays for `ms` milliseconds from now. A shorter one never ends a longer wait early. */
export function markEffectsBusy(ms: number): void {
  const end = performance.now() + ms;
  if (!(ms > 0) || end <= until) return;
  if (timer !== null) clearTimeout(timer);
  until = end;
  timer = setTimeout(clearEffectsBusy, ms);
  set(true);
}

export const effectsBusyNow = (): boolean => busy;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useEffectsBusy(): boolean {
  return useSyncExternalStore(subscribe, effectsBusyNow, () => false);
}
