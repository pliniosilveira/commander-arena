/**
 * Card size: how large cards are drawn (hand, battlefield, piles, popups and the highlight box),
 * on top of the text size setting. Remembered in localStorage like the text size. CSS reads the
 * factor as `--card-scale` (`styles.css`); the board's sizes drawn from numbers read it here.
 */
import { useSyncExternalStore } from 'react';
import { useTextScale } from './text-size';

export type CardSize = 'normal' | 'large' | 'xlarge';

export const CARD_SCALES: Readonly<Record<CardSize, number>> = {
  normal: 1,
  large: 1.25,
  xlarge: 1.5,
};

export const CARD_SIZE_OPTIONS: readonly { value: CardSize; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Large' },
  { value: 'xlarge', label: 'Huge' },
];

const KEY = 'commander-arena.card-size';
const DEFAULT: CardSize = 'normal';

export function readStoredCardSize(): CardSize | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'normal' || value === 'large' || value === 'xlarge' ? value : null;
  } catch {
    return null;
  }
}

let current: CardSize = DEFAULT;
const listeners = new Set<() => void>();

/** Reads the remembered size and applies it to the page. Call once when the app starts. */
export function applyStoredCardSize(): void {
  setCardSize(readStoredCardSize() ?? DEFAULT, false);
}

export function currentCardSize(): CardSize {
  return current;
}

export function setCardSize(size: CardSize, remember: boolean): void {
  current = size;
  if (typeof document !== 'undefined') document.documentElement.dataset.cardSize = size;
  if (remember) {
    try {
      window.localStorage.setItem(KEY, size);
    } catch {
      // Private windows and blocked storage: the size still applies for this visit.
    }
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCardSize(): CardSize {
  return useSyncExternalStore(subscribe, currentCardSize, () => DEFAULT);
}

/** The factor the board multiplies tile, pile and hand card sizes by: text size times card size. */
export function useBoardCardScale(): number {
  return useTextScale() * CARD_SCALES[useCardSize()];
}
