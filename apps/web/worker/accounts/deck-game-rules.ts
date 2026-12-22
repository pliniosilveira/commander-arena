/**
 * What the record of a deck travels as (issue 1222), shared by the Worker (`deck-games.ts`) and the page (`src/records/`). Pure.
 *
 * A finished game is one `DeckGame`, written once and never changed; the card list it was played with is a `DeckList`, named by a
 * key made from its cards. Games only ever add up, so devices need no merge rule: a game the server has already is skipped.
 */
import { DECK_LIMITS, isDeckId, isStamp } from './deck-rules';

export const LOSS_REASONS = [
  'life',
  'emptyLibrary',
  'poison',
  'commanderDamage',
  'concede',
  'effect',
] as const;
export type RecordedLoss = (typeof LOSS_REASONS)[number];

export interface DeckGame {
  readonly id: string;
  /** A saved deck's id, or `precon:<precon id>` for a precon, edited or not. */
  readonly deckId: string;
  /** The `DeckList` it was played with. */
  readonly listKey: string;
  /** Milliseconds since the epoch: when the game ended for the player. */
  readonly playedAt: number;
  readonly outcome: 'win' | 'lose' | 'draw';
  /** The turn it ended for the player, as the page numbers turns (`turn-label.ts`). */
  readonly round: number;
  /** How they lost; null for a win or a draw. */
  readonly reason: RecordedLoss | null;
  readonly seats: number;
}

export interface DeckList {
  readonly deckId: string;
  readonly key: string;
  /** The cards in a fixed order, one per line (`src/records/deck-list.ts`). */
  readonly cards: string;
}

export interface GamesUpload {
  readonly games: readonly DeckGame[];
  /** The list of every game of the upload, once each. */
  readonly lists: readonly DeckList[];
}

/** An answer of the server: the games after the one asked for, in its order, and the lists they name. */
export interface GamesPage extends GamesUpload {
  /** The last game of this page: ask for those after it next. */
  readonly cursor: number;
  readonly more: boolean;
}

export const GAME_LIMITS = {
  id: 64,
  cards: 16_384,
  /** Games one account keeps. */
  games: 10_000,
  /** Card lists one account keeps. */
  lists: 1000,
  /** Games in one upload. */
  perRequest: 100,
  /** Games in one answer. */
  perPage: 500,
} as const;

const GAME_ID = /^[a-z0-9-]+$/;
const LIST_KEY = /^[0-9a-f]{16}$/;

type Refused = { readonly refused: string };

export function readDeckGame(value: unknown, now: number): DeckGame | Refused {
  if (typeof value !== 'object' || value === null) return { refused: 'a game is not an object' };
  const { id, deckId, listKey, playedAt, outcome, round, reason, seats } = value as Record<
    string,
    unknown
  >;
  if (typeof id !== 'string' || id.length > GAME_LIMITS.id || !GAME_ID.test(id))
    return { refused: 'a game id is not valid' };
  if (!isDeckId(deckId)) return { refused: `game ${id}: the deck id is not valid` };
  if (typeof listKey !== 'string' || !LIST_KEY.test(listKey))
    return { refused: `game ${id}: the list key is not valid` };
  if (!isStamp(playedAt, now))
    return { refused: `game ${id}: the time is not valid (is this device's clock right?)` };
  if (outcome !== 'win' && outcome !== 'lose' && outcome !== 'draw')
    return { refused: `game ${id}: the outcome is not valid` };
  if (!isWhole(round, 0, 10_000)) return { refused: `game ${id}: the turn is not valid` };
  if (!isWhole(seats, 2, 8)) return { refused: `game ${id}: the number of seats is not valid` };
  const loss = LOSS_REASONS.find((known) => known === reason) ?? null;
  if (loss === null && reason !== null) return { refused: `game ${id}: the reason is not valid` };
  if (loss !== null && outcome !== 'lose')
    return { refused: `game ${id}: only a loss has a reason` };
  return { id, deckId, listKey, playedAt, outcome, round, reason: loss, seats };
}

export function readDeckList(value: unknown): DeckList | Refused {
  if (typeof value !== 'object' || value === null) return { refused: 'a list is not an object' };
  const { deckId, key, cards } = value as Record<string, unknown>;
  if (!isDeckId(deckId)) return { refused: 'a list has no valid deck id' };
  if (typeof key !== 'string' || !LIST_KEY.test(key))
    return { refused: `a list of ${deckId}: the key is not valid` };
  if (typeof cards !== 'string' || cards === '' || cards.length > GAME_LIMITS.cards)
    return { refused: `a list of ${deckId}: the cards are missing or too long` };
  return { deckId, key, cards };
}

function isWhole(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** The name of a list within an account. */
export const listId = (deckId: string, key: string): string => `${deckId} ${key}`;

/** A deleted deck takes its record with it; "Reset to default" of a precon (a tombstone too) does not. */
export const dropsRecord = (deck: { readonly id: string; readonly deleted: boolean }): boolean =>
  deck.deleted && !deck.id.startsWith('precon:');

/** Bytes of one upload: every list at its largest would not fit, so the page also splits by size. */
export const GAMES_BODY_BYTES = DECK_LIMITS.bodyBytes;
