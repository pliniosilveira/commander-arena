/**
 * Decks at a multiplayer table (SPEC 4.5, issue 753 step 2). A guest sends its deck as a `ReplayDeck`: the decklist, the precon it
 * edits if any, and the card data the host may not hold. The host builds it through the pipeline of an imported deck, with no
 * network: names resolve only against that card data and the precon's snapshot, the deck is validated (`validateDeck`) and must be
 * fully supported (`checkPlayable`), exactly as any deck the host would start a game with.
 */
import type { PreconSnapshot, ReplayDeck, SnapshotCard } from '@commander-arena/cards';
import type { DeckConfig } from '@commander-arena/engine';
import type { NewGameOptions, OpponentOptions } from '../game/protocol';
import { checkPlayable } from '../import/deck';
import { setGameImages } from '../ui/board/deck-images';
import { setGamePrintings } from '../ui/board/deck-printings';
import { setGamePrintingArt } from '../ui/board/printing-art';
import type { PreconDeck, ServiceFor } from './build';
import { snapshotClient } from './snapshot-client';

export type GuestDeck =
  | { readonly ok: true; readonly deck: DeckConfig }
  | { readonly ok: false; readonly reason: string };

/** Builds a guest's deck from its record, against the precon snapshots this build ships. */
export async function prepareGuestDeck(
  replay: ReplayDeck,
  snapshots: readonly PreconSnapshot[],
  serviceFor: ServiceFor,
): Promise<GuestDeck> {
  const decklist = replay.decklist;
  if (decklist === undefined) return { ok: false, reason: 'The deck has no list.' };
  let cards: readonly SnapshotCard[] = replay.cards ?? [];
  let asPrinted = false;
  if (replay.precon !== undefined) {
    const base = snapshots.find((s) => s.id === replay.precon);
    if (base === undefined)
      return { ok: false, reason: 'The deck edits a precon this game does not have.' };
    cards = [...base.cards, ...cards];
    asPrinted = decklist === base.decklist;
  }
  try {
    const report = await serviceFor(snapshotClient(cards)).run({
      text: decklist,
      deckName: replay.name,
    });
    // A guest's unedited precon is played as printed, a banned card included, as on the host (`buildPreconDeck`).
    const check = checkPlayable(report, { allowBanned: asPrinted });
    return check.ok
      ? { ok: true, deck: check.deck }
      : { ok: false, reason: `"${replay.name}" cannot be played: ${check.reason}.` };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: `"${replay.name}" could not be read: ${message}` };
  }
}

/** A guest ready to play, as the lobby hands it over. */
export interface SeatedGuest {
  readonly name: string;
  readonly replay: ReplayDeck;
  readonly deck: DeckConfig;
}

/** A seat after the host's: a guest (a human seat) or an AI player with its prepared deck. */
export type OtherSeat =
  | ({ readonly kind: 'guest' } & SeatedGuest)
  | { readonly kind: 'ai'; readonly deck: Extract<PreconDeck, { ok: true }> };

export interface MultiplayerRequest {
  readonly seed: number;
  readonly hostName: string;
  /** The host's deck, prepared (`Precons.prepare`). */
  readonly host: Extract<PreconDeck, { ok: true }>;
  /** The seats after the host's, in turn order: seats 1, 2, … (at most four seats in all; the lobby keeps to that). */
  readonly others: readonly OtherSeat[];
  /** Which agent plays every AI seat: the built-in one, or Claude (the host's page holds the key). */
  readonly kind: 'normal' | 'claude';
  /** What the pages call each seat (`seatLabelOf`). */
  readonly seatLabels: readonly string[];
}

/**
 * The options of a multiplayer game: the host at seat 0, then the others in the turn order the host chose, the guests as human
 * seats (`OpponentOptions.human`) and the AIs as AI seats. The board draws the host's and the AIs' cards from their stored
 * pictures; a guest's cards, whose record carries no pictures, are drawn by name.
 */
export function multiplayerOptions(request: MultiplayerRequest): NewGameOptions {
  const { host, others } = request;
  const opponents: OpponentOptions[] = others.map((o) =>
    o.kind === 'guest'
      ? { deck: o.replay.name, cards: o.deck, human: { name: o.name } }
      : { deck: o.deck.info.id, cards: o.deck.deck, preconName: o.deck.info.name },
  );
  setGamePrintings([
    host.info.decklist,
    ...others.map((o) => (o.kind === 'guest' ? (o.replay.decklist ?? '') : o.deck.info.decklist)),
  ]);
  setGameImages([host.images, ...others.map((o) => (o.kind === 'guest' ? [] : o.deck.images))]);
  setGamePrintingArt([
    host.printingArt,
    ...others.map((o) => (o.kind === 'guest' ? {} : o.deck.printingArt)),
  ]);
  return {
    seed: request.seed,
    humanDeck: host.info.id,
    humanCards: host.deck,
    humanPreconName: host.info.name,
    aiDeck: opponents[0]?.deck ?? '',
    opponents,
    replayDecks: [
      host.replay,
      ...others.map((o) => (o.kind === 'guest' ? o.replay : o.deck.replay)),
    ],
    hostName: request.hostName,
    seatLabels: request.seatLabels,
    ai: request.kind,
  };
}
