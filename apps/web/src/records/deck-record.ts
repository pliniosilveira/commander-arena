/** The record of a deck (issue 1222): what one finished game adds to it, and the numbers the page shows of it. Pure. */
import type { DeckGame, DeckList, RecordedLoss } from '../../worker/accounts/deck-game-rules';
import type { NewGameOptions, Snapshot } from '../game/protocol';
import { savedDeckIdOf } from '../precons/choices';
import { outcomeFor, ownResult } from '../ui/screens/game-over-model';
import { cardChanges, playedList } from './deck-list';
import type { DeckRecord, DeckVersion, Tallied } from './types';

export type { DeckGame, DeckList, DeckRecord, DeckVersion, Tallied };

/** A game the player concedes before their own turn after this one is not recorded. */
export const SKIPPED_TURNS = 3;

export const preconRecordId = (preconId: string): string => `precon:${preconId}`;

/** The deck of the player's own seat: the pick (`saved:<deck id>` or a precon's id) and its list; null when there is none to record. */
export function ownDeckOf(
  options: NewGameOptions,
  isPrecon: (id: string) => boolean,
): { readonly deckId: string; readonly decklist: string } | null {
  const pick = options.ownDeck?.pick ?? options.humanDeck;
  const decklist = options.ownDeck?.decklist ?? options.replayDecks?.[0]?.decklist;
  if (decklist === undefined) return null;
  const saved = savedDeckIdOf(pick);
  if (saved !== null) return { deckId: saved, decklist };
  return isPrecon(pick) ? { deckId: preconRecordId(pick), decklist } : null;
}

/** The game as the record keeps it, from the first snapshot in which it is over for the player; null when it does not count. */
export function gameOf(
  snapshot: Snapshot,
  deck: { readonly deckId: string; readonly decklist: string },
  id: string,
  playedAt: number,
): { readonly game: DeckGame; readonly list: DeckList } | null {
  const { view, recap, playOn } = snapshot;
  if (view.result === null || recap === undefined) return null;
  const { viewer } = view;
  const outcome = outcomeFor(ownResult(view.result, viewer, playOn), viewer);
  const out = recap.markers.find((m) => m.kind === 'out' && m.seat === viewer);
  const reason: RecordedLoss | null = outcome === 'lose' && out?.kind === 'out' ? out.reason : null;
  const ownTurns = recap.turns.filter((t) => t.turn > 0 && t.activeSeat === viewer).length;
  if (reason === 'concede' && ownTurns <= SKIPPED_TURNS) return null;
  const played = playedList(deck.decklist);
  if (played.cards === '') return null;
  const last = recap.turns.find((t) => t.turn === out?.turn) ?? recap.turns.at(-1);
  return {
    game: {
      id,
      deckId: deck.deckId,
      listKey: played.key,
      playedAt,
      outcome,
      round: last?.round ?? 0,
      reason,
      seats: view.seats.length,
    },
    list: { deckId: deck.deckId, ...played },
  };
}

function tallied(games: readonly DeckGame[]): Tallied {
  const losses = games.filter((g) => g.outcome === 'lose');
  // The newest first, so that of two reasons as common the later one is named.
  const times = new Map<RecordedLoss, number>();
  for (const { reason } of [...losses].reverse()) {
    if (reason !== null) times.set(reason, (times.get(reason) ?? 0) + 1);
  }
  const [top] = [...times].sort((a, b) => b[1] - a[1]);
  const turns = games.reduce((sum, g) => sum + g.round, 0);
  return {
    games: games.length,
    wins: games.filter((g) => g.outcome === 'win').length,
    draws: games.filter((g) => g.outcome === 'draw').length,
    averageTurn: games.length === 0 ? 0 : Math.round((turns / games.length) * 10) / 10,
    commonLoss: top === undefined ? null : { reason: top[0], times: top[1], losses: losses.length },
  };
}

/**
 * The record of one deck from its games. Its versions are numbered by when each list was first played, so every device that has the
 * same games numbers them alike; a list played again after others is still the version it was.
 */
export function recordOf(
  games: readonly DeckGame[],
  lists: ReadonlyMap<string, string>,
): DeckRecord | null {
  if (games.length === 0) return null;
  const inOrder = [...games].sort((a, b) => a.playedAt - b.playedAt || (a.id < b.id ? -1 : 1));
  const byList = new Map<string, DeckGame[]>();
  for (const game of inOrder) {
    byList.set(game.listKey, [...(byList.get(game.listKey) ?? []), game]);
  }
  let before: string | undefined;
  const versions = [...byList].map(([key, played], index): DeckVersion => {
    const cards = lists.get(key);
    const changes =
      before === undefined || cards === undefined
        ? { added: [], removed: [] }
        : cardChanges(before, cards);
    before = cards;
    return {
      ...tallied(played),
      ...changes,
      number: index + 1,
      firstPlayed: played[0]?.playedAt ?? 0,
      lastPlayed: played.at(-1)?.playedAt ?? 0,
    };
  });
  return { ...tallied(inOrder), versions: versions.reverse() };
}
