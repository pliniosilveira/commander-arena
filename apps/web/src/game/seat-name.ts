/**
 * Who a seat is called in text: "You", "Opponent" in a two-player game, "Opponent 1", "Opponent 2" and
 * so on in a game with more seats (numbered in seat order, skipping the viewer). `seatCount` defaults
 * to 2, so a caller that does not know it gets the 1v1 words.
 */
import type { SeatId } from '@commander-arena/engine';

// The names the player gives the opponents (a double-click on a name on the board), remembered in
// this browser by seat and read when the page loads (`loadStoredSeatNames`); with no name every
// function below says what it always said.
const custom = new Map<SeatId, string>();
const listeners = new Set<() => void>();
let version = 0;
const STORAGE_KEY = 'commander-arena.seat-names';

/** The name the player gave a seat, if any. */
export function customSeatName(seat: SeatId): string | undefined {
  return custom.get(seat);
}

/** Gives a seat a name (an empty one takes it back) and remembers it in this browser. */
export function setSeatName(seat: SeatId, name: string): void {
  const trimmed = name.trim().slice(0, 24);
  if (trimmed === '') custom.delete(seat);
  else custom.set(seat, trimmed);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(custom)));
  } catch {
    // Storage may be unavailable (private mode): the name lasts until the page closes.
  }
  version += 1;
  for (const listener of listeners) listener();
}

/** Reads the names remembered in this browser. */
export function loadStoredSeatNames(): void {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (typeof stored !== 'object' || stored === null) return;
    for (const [seat, name] of Object.entries(stored)) {
      if (typeof name === 'string' && name.trim() !== '') custom.set(Number(seat), name.trim());
    }
    version += 1;
  } catch {
    // A broken entry is ignored: the seats keep their usual names.
  }
}

/** For `useSyncExternalStore`: a name changed. */
export function subscribeSeatNames(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function seatNamesVersion(): number {
  return version;
}

/** "You", "Opponent" or "Opponent N". */
export function seatNameOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'You';
  const named = custom.get(seat);
  if (named !== undefined) return named;
  if (seatCount <= 2) return 'Opponent';
  return `Opponent ${seat - (seat > viewer ? 1 : 0) + 1}`;
}

/** "Your", "Opponent's" or "Opponent N's". */
export function possessiveOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  return seat === viewer ? 'Your' : `${seatNameOf(seat, viewer, seatCount)}'s`;
}

/**
 * The wording of the sentences that say "the opponent" with an article, for a seat. With two seats it is the 1v1 text exactly ("The opponent", "the opponent's"); with more it is the
 * numbered name ("Opponent 2", "Opponent 2's"), which has no article. `start` forms open a sentence, `mid` forms sit inside one (issue 537).
 */
export function startNameOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'You';
  return seatCount <= 2 && !custom.has(seat) ? 'The opponent' : seatNameOf(seat, viewer, seatCount);
}

export function midNameOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'you';
  return seatCount <= 2 && !custom.has(seat) ? 'the opponent' : seatNameOf(seat, viewer, seatCount);
}

export function startPossessiveOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'Your';
  return seatCount <= 2 && !custom.has(seat)
    ? "The opponent's"
    : possessiveOf(seat, viewer, seatCount);
}

export function midPossessiveOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'your';
  return seatCount <= 2 && !custom.has(seat)
    ? "the opponent's"
    : possessiveOf(seat, viewer, seatCount);
}

/** "your", "opponent's" (two seats) or "Opponent 2's": the owner of a card named after it ("Face-down card, opponent's"). */
export function bareMidPossessiveOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'your';
  return seatCount <= 2 && !custom.has(seat) ? "opponent's" : possessiveOf(seat, viewer, seatCount);
}
