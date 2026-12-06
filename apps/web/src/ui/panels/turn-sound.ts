/**
 * The "Turn sound" setting and the chime played when a turn starts (`Universe.tsx`). On by
 * default, remembered in localStorage like the other settings (which may be unavailable: the choice
 * then holds for the visit). The chime is made with the Web Audio API, so there is no sound file: two
 * soft rising notes when your turn starts, one lower note when an opponent's does. The browser may
 * keep audio off until the page has had a click or a key press; the first turn then stays silent.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'commander-arena.turn-sound';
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

export function setTurnSound(on: boolean): void {
  current = on;
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Storage unavailable: the choice holds for this visit.
  }
  for (const l of listeners) l();
}

export function useTurnSound(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => DEFAULT,
  );
}

let context: AudioContext | null = null;

/** One note: a sine with a short attack and a soft fade, `start` seconds from now. */
function note(ctx: AudioContext, freq: number, start: number, length: number, volume: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  const t = ctx.currentTime + start;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

/** Plays the turn chime: `mine` for your own turn (two rising notes), else one lower note. */
export function playTurnChime(mine: boolean): void {
  if (!current) return;
  try {
    context ??= new AudioContext();
    const ctx = context;
    if (ctx.state === 'suspended') void ctx.resume();
    if (mine) {
      note(ctx, 659.25, 0, 0.35, 0.09); // E5
      note(ctx, 987.77, 0.12, 0.5, 0.08); // B5
    } else {
      note(ctx, 392, 0, 0.4, 0.06); // G4
    }
  } catch {
    // No audio in this browser: the turn starts in silence.
  }
}
