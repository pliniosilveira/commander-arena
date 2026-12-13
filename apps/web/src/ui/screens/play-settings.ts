/**
 * The game choices of the Settings screen that the start screen reads when it opens: the free first mulligan
 * (remembered in localStorage like the other settings, which may be unavailable: the choice then holds for the
 * visit only) and the seed text (kept for the visit only, so a reload never replays an old shuffle by surprise).
 */
const MULLIGAN_KEY = 'commander-arena.free-mulligan';

/** The free first mulligan is on unless the player turned it off. */
export function readFreeMulligan(): boolean {
  try {
    return window.localStorage.getItem(MULLIGAN_KEY) !== 'off';
  } catch {
    return visitMulligan;
  }
}

let visitMulligan = true;

export function storeFreeMulligan(on: boolean): void {
  visitMulligan = on;
  try {
    window.localStorage.setItem(MULLIGAN_KEY, on ? 'on' : 'off');
  } catch {
    // Private windows and blocked storage: the choice still applies for this visit.
  }
}

let seedText = '';

/** What the player typed in the seed field; an empty text means a random seed. */
export function readSeedText(): string {
  return seedText;
}

export function storeSeedText(text: string): void {
  seedText = text;
}
