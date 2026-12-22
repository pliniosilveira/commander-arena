/**
 * Who a seat is called in text: "You", "Opponent" in a two-player game, "Opponent 1", "Opponent 2" and
 * so on in a game with more seats (numbered in seat order, skipping the viewer). `seatCount` defaults
 * to 2, so a caller that does not know it gets the 1v1 words.
 */
import type { SeatId } from '@commander-arena/engine';

/**
 * The `viewer` of a text for someone who was not in the game (a shared recap, issue 1222): no seat is "you", every seat has its
 * name, and one without a name is "Player N".
 */
export const NO_VIEWER: SeatId = -1;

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

// The deck names of the seats of the running game, by seat. In a game with more than two seats an
// opponent is called after its deck (also in a game of two); two opponents with the same deck get " 2", " 3" after it.
let deckNames: readonly (string | undefined)[] = [];

/** Sets the deck name of each seat (in seat order) for the game that starts. Empty names are ignored. */
export function setDeckSeatNames(names: readonly (string | undefined)[]): void {
  const clean = names.map((n) => (n === undefined || n.trim() === '' ? undefined : n.trim()));
  const total = new Map<string, number>();
  for (const n of clean) if (n !== undefined) total.set(n, (total.get(n) ?? 0) + 1);
  const seen = new Map<string, number>();
  deckNames = clean.map((n) => {
    if (n === undefined || (total.get(n) ?? 0) < 2) return n;
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return `${n} ${k}`;
  });
  version += 1;
  for (const listener of listeners) listener();
}

/** Whether a seat has a name of its own (given by the player, or its deck's). */
function hasName(seat: SeatId): boolean {
  return custom.has(seat) || deckNames[seat] !== undefined;
}

/** Whether a sentence calls the seat "the opponent": the other player of a duel, with no name, told to the first. */
function isTheOpponent(seat: SeatId, viewer: SeatId, seatCount: number): boolean {
  return seatCount <= 2 && viewer !== NO_VIEWER && !hasName(seat);
}

/** The deck name of a seat in the running game, if known. */
export function deckSeatName(seat: SeatId): string | undefined {
  return deckNames[seat];
}

/** "You", "Opponent" or the opponent's deck name ("Opponent N" when the deck is unknown). */
export function seatNameOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'You';
  const named = custom.get(seat);
  if (named !== undefined) return named;
  const deck = deckNames[seat];
  if (deck !== undefined) return deck;
  if (viewer === NO_VIEWER) return `Player ${seat + 1}`;
  if (seatCount <= 2) return 'Opponent';
  return `Opponent ${seat - (seat > viewer ? 1 : 0) + 1}`;
}

/**
 * The name on the player's own strip: "You", and the account's name after it when signed in ("You (Ada)"), cut to 24 characters
 * like a seat's name. Sentences keep saying "You" (`seatNameOf`).
 */
export function ownSeatLabel(label: string, accountName: string | null): string {
  const name = accountName?.trim() ?? '';
  if (name === '') return label;
  return `${label} (${name.length > 24 ? `${name.slice(0, 23)}…` : name})`;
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
  return isTheOpponent(seat, viewer, seatCount)
    ? 'The opponent'
    : seatNameOf(seat, viewer, seatCount);
}

export function midNameOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'you';
  return isTheOpponent(seat, viewer, seatCount)
    ? 'the opponent'
    : seatNameOf(seat, viewer, seatCount);
}

export function startPossessiveOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'Your';
  return seatCount <= 2 && !hasName(seat)
    ? "The opponent's"
    : possessiveOf(seat, viewer, seatCount);
}

export function midPossessiveOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'your';
  return seatCount <= 2 && !hasName(seat)
    ? "the opponent's"
    : possessiveOf(seat, viewer, seatCount);
}

/** "your", "opponent's" (two seats) or "Opponent 2's": the owner of a card named after it ("Face-down card, opponent's"). */
export function bareMidPossessiveOf(seat: SeatId, viewer: SeatId, seatCount = 2): string {
  if (seat === viewer) return 'your';
  return seatCount <= 2 && !hasName(seat) ? "opponent's" : possessiveOf(seat, viewer, seatCount);
}
