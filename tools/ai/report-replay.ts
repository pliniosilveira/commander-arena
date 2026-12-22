// The replay of an AI report (issue 627): the block the game's "That was a dumb move" button writes into an issue is found,
// decompressed and read (`parseAiReportText` of the cards package), every deck is rebuilt the way the web app built it, and the
// action log is replayed through `createGame` and `applyAction` up to the reported decision. Nothing of the issue is executed: the
// record is data, checked by its schema, and each action goes through the engine, which refuses an action that is not legal.
//
// A deck is rebuilt by the web app's own pipeline (the same modules as tools/ai/precons.ts): a shipped precon from its snapshot in
// apps/web/src/precons/snapshots/ or challenges/, plus the card data the record carries for the cards the snapshot lacks; a saved
// deck from the carried card data, or from Scryfall when the report has card names only (report-cards.ts); a hidden test deck from
// its id (apps/web/src/game/precons.ts). A "Report issue" issue carries the same game with no reported decision (`gameOfBody`).

import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
  type AiReport,
  aiReportPayload,
  type GameReport,
  gameReportPayload,
  PARSER_VERSION,
  type PreconSnapshot,
  parseAiReportText,
  parseGameReportText,
  type ReplayDeck,
} from '@commander-arena/cards';
import {
  type Action,
  applyAction,
  createGame,
  type DeckConfig,
  ENGINE_VERSION,
  type GameEvent,
  type GameState,
} from '@commander-arena/engine';
import { deckFor, isHiddenDeckId, preconById } from '../../apps/web/src/game/precons.ts';
import { buildDeck, readSnapshots, SNAPSHOT_FOLDER } from './precons.ts';
import { type CardLookup, withCards } from './report-cards.ts';

/** Where the challenge opponents' snapshots live, beside the precons'. */
const CHALLENGE_FOLDER = path.join(SNAPSHOT_FOLDER, '..', 'challenges');

/** The record of an issue description; throws, saying why, when the block is missing or damaged. */
export function reportOfBody(body: string): AiReport {
  const payload = aiReportPayload(body);
  if (payload === null)
    throw new Error('the description has no "Game replay for the AI coach" block');
  return parseAiReportText(unzipped(payload));
}

/** The whole game a "Report issue" description carries, or null when it has none; throws, saying why, when it is damaged. */
export function gameOfBody(body: string): GameReport | null {
  const payload = gameReportPayload(body);
  return payload === null ? null : parseGameReportText(unzipped(payload));
}

function unzipped(payload: string): string {
  try {
    return gunzipSync(Buffer.from(payload, 'base64url')).toString('utf8');
  } catch (error) {
    throw new Error(
      `the replay does not decompress: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** Warnings when the report was made by another engine or parser than this tree's: the replay may then differ or fail. */
export function versionWarnings(report: Pick<AiReport, 'engine' | 'parser'>): string[] {
  const out: string[] = [];
  const check = (what: string, theirs: number, ours: number): void => {
    if (theirs === ours) return;
    const relation = theirs > ours ? 'newer than' : 'older than';
    out.push(
      `The report was made with ${what} ${theirs}, ${relation} this tree's ${ours}: the replay may differ from the game.`,
    );
  };
  check('engine', report.engine, ENGINE_VERSION);
  check('card parser', report.parser, PARSER_VERSION);
  return out;
}

let challengeAndPrecons: readonly PreconSnapshot[] | undefined;

function shippedSnapshot(id: string): PreconSnapshot | undefined {
  challengeAndPrecons ??= [
    ...readSnapshots(SNAPSHOT_FOLDER).snapshots,
    ...readSnapshots(CHALLENGE_FOLDER).snapshots,
  ];
  return challengeAndPrecons.find((s) => s.id === id);
}

/**
 * The engine deck of one seat, built as the web app built it; throws with the reason when it cannot be. `lookup` finds the cards the
 * record only names; without it such a deck is refused.
 */
export async function rebuildDeck(
  given: ReplayDeck,
  seat: number,
  lookup?: CardLookup,
): Promise<DeckConfig> {
  let deck = given;
  if (deck.hidden !== undefined) {
    if (!isHiddenDeckId(deck.hidden)) {
      throw new Error(`seat ${seat}: there is no hidden test deck "${deck.hidden}" in this tree`);
    }
    return deckFor(preconById(deck.hidden));
  }
  const base = deck.precon === undefined ? undefined : shippedSnapshot(deck.precon);
  if (deck.precon !== undefined && base === undefined) {
    throw new Error(`seat ${seat}: there is no precon "${deck.precon}" in this tree`);
  }
  if (deck.decklist === undefined && base !== undefined) {
    deck = { ...deck, decklist: base.decklist };
  }
  if (lookup !== undefined) {
    try {
      deck = await withCards(deck, base?.cards ?? [], lookup);
    } catch (error) {
      throw new Error(`seat ${seat}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const built = await buildDeck(
    {
      id: base?.id ?? 'replay',
      name: deck.name === '' ? `seat ${seat}` : deck.name,
      blurb: '',
      source: 'AI report',
      decklist: deck.decklist ?? '',
      cards: [...(base?.cards ?? []), ...(deck.cards ?? [])],
    },
    { allowBanned: base !== undefined && deck.decklist === base.decklist },
  );
  if (!built.ok) throw new Error(`seat ${seat}: ${built.reason}`);
  return built.deck;
}

export interface ReplayedStep {
  readonly index: number;
  readonly seat: number;
  readonly action: Action;
  readonly before: GameState;
  readonly after: GameState;
  readonly events: readonly GameEvent[];
}

export type Replay =
  | {
      readonly ok: true;
      /** The state at the reported decision, before the reported action. */
      readonly position: GameState;
      /** Every step before the reported one, then the reported one, with the states around it. */
      readonly steps: readonly ReplayedStep[];
    }
  | { readonly ok: false; readonly reason: string };

export type GameReplay =
  | { readonly ok: true; readonly steps: readonly ReplayedStep[]; readonly start: GameState }
  | { readonly ok: false; readonly reason: string };

/** Replays a whole game: its decks rebuilt, then every action through the engine. `check` may stop before an action. */
export async function replayGame(
  game: Pick<AiReport, 'seed' | 'freeMulligan' | 'decks' | 'emblems' | 'actions'>,
  lookup?: CardLookup,
  check: (state: GameState, index: number) => string | null = () => null,
): Promise<GameReplay> {
  let state: GameState;
  try {
    const decks: DeckConfig[] = [];
    for (const [seat, deck] of game.decks.entries()) {
      decks.push(await rebuildDeck(deck, seat, lookup));
    }
    try {
      state = createGame({
        seed: game.seed,
        decks,
        settings: { freeFirstMulligan: game.freeMulligan },
        ...(game.emblems.length === 0 ? {} : { startingEmblems: game.emblems }),
      }).state;
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      throw new Error(`the game cannot be created: ${why}`);
    }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
  const start = state;
  const steps: ReplayedStep[] = [];
  for (const [index, step] of game.actions.entries()) {
    const stopped = check(state, index);
    if (stopped !== null) return { ok: false, reason: stopped };
    const applied = applyAction(state, step.seat, step.action);
    if (!applied.ok) {
      return {
        ok: false,
        reason: `action ${index} (seat ${step.seat}, ${step.action.kind}) was refused: ${applied.error}`,
      };
    }
    steps.push({
      index,
      seat: step.seat,
      action: step.action,
      before: state,
      after: applied.state,
      events: applied.events,
    });
    state = applied.state;
  }
  return { ok: true, steps, start };
}

/** Replays the record to the reported decision and checks that the engine accepts the reported action there. */
export async function replayReport(report: AiReport, lookup?: CardLookup): Promise<Replay> {
  const replay = await replayGame(report, lookup, (state, index) =>
    index === report.reported && state.pending?.seat !== report.aiSeat
      ? `at action ${index} the engine asks seat ${state.pending?.seat ?? 'nobody'}, not the AI seat ${report.aiSeat}`
      : null,
  );
  if (!replay.ok) return replay;
  const position = replay.steps[report.reported]?.before ?? replay.start;
  return { ok: true, position, steps: replay.steps };
}
