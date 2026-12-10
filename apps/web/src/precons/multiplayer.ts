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
  if (replay.precon !== undefined) {
    const base = snapshots.find((s) => s.id === replay.precon);
    if (base === undefined)
      return { ok: false, reason: 'The deck edits a precon this game does not have.' };
    cards = [...base.cards, ...cards];
  }
  try {
    const report = await serviceFor(snapshotClient(cards)).run({
      text: decklist,
      deckName: replay.name,
    });
    const check = checkPlayable(report);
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

export interface MultiplayerRequest {
  readonly seed: number;
  readonly hostName: string;
  /** The host's deck, prepared (`Precons.prepare`). */
  readonly host: Extract<PreconDeck, { ok: true }>;
  /** The guests in seat order: seats 1, 2, … */
  readonly guests: readonly SeatedGuest[];
  /** The AI players after the guests, each with its prepared deck (none: a table of humans only). */
  readonly ais: readonly Extract<PreconDeck, { ok: true }>[];
  /** Which agent plays every AI seat: the built-in one, or Claude (the host's page holds the key). */
  readonly kind: 'normal' | 'claude';
  /** What the pages call each seat (`seatLabelOf`). */
  readonly seatLabels: readonly string[];
}

/**
 * The options of a multiplayer game: the host at seat 0, the guests at seats 1 to N as human seats (`OpponentOptions.human`), then
 * the AIs, if any (at most four seats in all; the lobby keeps to that). The board draws the host's and the AI's cards from their stored pictures; a guest's cards, whose record carries no
 * pictures, are drawn by name.
 */
export function multiplayerOptions(request: MultiplayerRequest): NewGameOptions {
  const { host, ais } = request;
  const opponents: OpponentOptions[] = request.guests.map((g) => ({
    deck: g.replay.name,
    cards: g.deck,
    human: { name: g.name },
  }));
  for (const ai of ais) {
    opponents.push({ deck: ai.info.id, cards: ai.deck, preconName: ai.info.name });
  }
  const guestLists = request.guests.map((g) => g.replay.decklist ?? '');
  setGamePrintings([host.info.decklist, ...guestLists, ...ais.map((ai) => ai.info.decklist)]);
  setGameImages([host.images, ...request.guests.map(() => []), ...ais.map((ai) => ai.images)]);
  setGamePrintingArt([
    host.printingArt,
    ...request.guests.map(() => ({})),
    ...ais.map((ai) => ai.printingArt),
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
      ...request.guests.map((g) => g.replay),
      ...ais.map((ai) => ai.replay),
    ],
    hostName: request.hostName,
    seatLabels: request.seatLabels,
    ai: request.kind,
  };
}
