/**
 * The "End-game music" setting and the player of the two pieces of `game-end-score.ts`
 * (`GameOver.tsx`). On by default, remembered like the turn sound (`turn-sound.ts`), and silent where
 * the browser keeps audio off or has none.
 */
import { useSyncExternalStore } from 'react';
import { DEFEAT, type Note, VICTORY } from './game-end-score';

const KEY = 'commander-arena.end-music';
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
let context: AudioContext | null = null;
/** The volume knob of the piece playing now: cutting it silences the piece. */
let playing: GainNode | null = null;

export function stopEndMusic(): void {
  playing?.disconnect();
  playing = null;
}

export function setEndMusic(on: boolean): void {
  current = on;
  if (!on) stopEndMusic();
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Storage unavailable: the choice holds for this visit.
  }
  for (const l of listeners) l();
}

export function useEndMusic(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => DEFAULT,
  );
}

function schedule(ctx: AudioContext, out: AudioNode, note: Note): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = note.wave;
  osc.frequency.value = note.freq;
  const t = ctx.currentTime + note.start;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(note.volume, t + note.attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + note.length);
  osc.connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + note.length + 0.05);
}

/** Plays the piece of the result once; a draw has none. */
export function playEndMusic(outcome: 'win' | 'lose' | 'draw'): void {
  stopEndMusic();
  if (!current || outcome === 'draw') return;
  try {
    context ??= new AudioContext();
    const ctx = context;
    if (ctx.state === 'suspended') void ctx.resume();
    const out = ctx.createGain();
    // A low-pass filter takes the harsh edge off the sawtooth brass.
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 2600;
    out.connect(soften).connect(ctx.destination);
    playing = out;
    for (const note of outcome === 'win' ? VICTORY : DEFEAT) schedule(ctx, out, note);
  } catch {
    // No audio in this browser: the game ends in silence.
  }
}
