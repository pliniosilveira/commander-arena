/**
 * The "Phase bar" setting: whether the bar of turn steps above the hand (`StepBar.tsx`) is shown. On
 * by default, remembered in localStorage like the other display settings (which may be unavailable:
 * the choice then holds for the visit). Hiding it only frees the space; the stops of the settings
 * panel keep working.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'commander-arena.phase-bar';
const DEFAULT = true;

function readStored(): boolean | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'on' ? true : value === 'off' ? false : null;
  } catch {
    return null;
  }
}

let current = readStored() ?? DEFAULT;
const listeners = new Set<() => void>();

export function setStepBarVisible(on: boolean): void {
  current = on;
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Storage unavailable: the choice holds for this visit.
  }
  for (const l of listeners) l();
}

export function useStepBarVisible(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => current,
  );
}
