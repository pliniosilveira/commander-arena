// The work of tools/ai/human-compare.ts: read a "Submit my games" file, replay each game, and at each decision of the human seat ask
// the HeuristicAgent what it would have done from the human's own view (`getView(state, human)`, never the full state). Optionally the
// human's move and the AI's move are both played out on the same redrawn copies (human-compare-playout.ts), so a human move is judged,
// not assumed right.
//
// A game made by another engine or card parser than this tree's is not replayed here: it is reported with the commit to replay it at.
// Nothing of the file is executed: each game is data checked by its schema, and each action goes through the engine.

import { gunzipSync } from 'node:zlib';
import { DEFAULT_BUDGET_MS, HeuristicAgent, summarizeAction } from '@commander-arena/ai';
import {
  HISTORY_HUMAN_SEAT,
  type HistoryGame,
  PARSER_VERSION,
  type ParsedHistoryGame,
  parseHistoryFileText,
} from '@commander-arena/cards';
import {
  type Action,
  applyAction,
  createGame,
  createRng,
  type DeckConfig,
  determinize,
  ENGINE_VERSION,
  type GameState,
  type GameView,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import { rebuildDeck } from './report-replay.ts';

/** The decision kinds the report names first; any other kind is reported by the engine's own name. */
export const NAMED_KINDS = [
  'main-phase priority',
  'other priority',
  'attackers',
  'blockers',
  'targets',
  'mulligan',
] as const;

/** The games of a downloaded file (gzip, or the JSON itself); throws when it is not a history file. */
export function readHistoryFile(bytes: Uint8Array): ParsedHistoryGame[] {
  const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = Buffer.from(gzipped ? gunzipSync(bytes) : bytes).toString('utf8');
  return parseHistoryFileText(text);
}

/** Why this tree cannot replay `game`, with where to replay it; null when it can. */
export function incompatibility(game: HistoryGame): string | null {
  const differs: string[] = [];
  if (game.engine !== ENGINE_VERSION)
    differs.push(`engine ${game.engine} (this tree: ${ENGINE_VERSION})`);
  if (game.parser !== PARSER_VERSION)
    differs.push(`card parser ${game.parser} (this tree: ${PARSER_VERSION})`);
  if (differs.length === 0) return null;
  return `played with ${differs.join(', ')}; ${replayAt(game)}`;
}

/** Where to replay a game this tree does not replay. */
export function replayAt(game: HistoryGame): string {
  return game.app === 'dev' || game.app === ''
    ? 'it was played on a development build, so no commit is known to replay it at'
    : `replay it at commit ${game.app} (git worktree add <dir> ${game.app}, then run this tool there)`;
}

/**
 * The kind of the decision `seat` answers with `action` at `state`, or null when it is not a decision worth comparing: a mana
 * payment or a mana ability (the autopilot's or the planner's work), a concession, or no decision of that seat.
 */
export function decisionKind(state: GameState, seat: SeatId, action: Action): string | null {
  const pending = state.pending;
  if (pending === null || pending.seat !== seat) return null;
  if (action.kind === 'concede' || action.kind === 'activateAbility') return null;
  switch (pending.kind) {
    case 'payMana':
      return null;
    case 'priority': {
      const main = state.turn.step === 'precombatMain' || state.turn.step === 'postcombatMain';
      return main && state.turn.activeSeat === seat && state.stack.length === 0
        ? 'main-phase priority'
        : 'other priority';
    }
    case 'declareAttackers':
      return 'attackers';
    case 'declareBlockers':
      return 'blockers';
    case 'targets':
      return 'targets';
    case 'mulligan':
    case 'mulliganBottom':
      return 'mulligan';
    default:
      return pending.kind;
  }
}

/** The JSON of a value with its keys sorted and undefined fields dropped. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The fields whose order means nothing: a set of attacks, of blocks, of chosen cards. */
const UNORDERED: Readonly<Record<string, string>> = {
  declareAttackers: 'attacks',
  declareBlockers: 'blocks',
  chooseCards: 'objects',
};

function normalized(action: Action): string {
  const field = UNORDERED[action.kind];
  if (field === undefined) return canonical(action);
  const list = (action as unknown as Record<string, unknown>)[field];
  if (!Array.isArray(list)) return canonical(action);
  const sorted = list.map(canonical).sort();
  return canonical({ ...action, [field]: sorted });
}

/** Whether two actions make the same choice: equal up to field order and the order of a set of choices. */
export function sameAction(a: Action, b: Action): boolean {
  return normalized(a) === normalized(b);
}

export interface Decision {
  /** The index of the human's action in the game's action log. */
  readonly index: number;
  readonly kind: string;
  readonly turn: number;
  readonly step: string;
  readonly human: Action;
  /** What the AI would have done, or null when it failed (`error`). */
  readonly ai: Action | null;
  readonly humanText: string;
  readonly aiText: string;
  readonly agree: boolean;
  readonly error?: string;
  /** The state before the human's action: kept for a play-out of a disagreement. */
  readonly before: GameState;
}

export type GameComparison =
  | { readonly ok: true; readonly decisions: readonly Decision[] }
  | { readonly ok: false; readonly reason: string };

export async function rebuildDecks(game: HistoryGame): Promise<DeckConfig[]> {
  const decks: DeckConfig[] = [];
  for (const [seat, deck] of game.decks.entries()) decks.push(await rebuildDeck(deck, seat));
  return decks;
}

/**
 * Replays `game` and asks a HeuristicAgent, seated as the human, what it would do at each of the human's decisions. The agent sees
 * the human's view only; its own look-ahead redraws what the human could not see (`determinize` from the human seat).
 */
export async function compareGame(
  game: HistoryGame,
  onProgress?: (done: number, total: number) => void,
): Promise<GameComparison> {
  const human = HISTORY_HUMAN_SEAT;
  let state: GameState;
  try {
    state = createGame({
      seed: game.seed,
      decks: await rebuildDecks(game),
      settings: { freeFirstMulligan: game.freeMulligan },
      ...(game.emblems.length === 0 ? {} : { startingEmblems: game.emblems }),
    }).state;
  } catch (error) {
    return { ok: false, reason: `the game cannot be rebuilt: ${messageOf(error)}` };
  }
  const agent = new HeuristicAgent({ seed: game.seed });
  let clock = 0;
  const decisions: Decision[] = [];
  for (const [index, step] of game.actions.entries()) {
    onProgress?.(index, game.actions.length);
    const kind = step.seat === human ? decisionKind(state, human, step.action) : null;
    if (kind !== null) {
      const view = getView(state, human);
      let ai: Action | null = null;
      let error: string | undefined;
      try {
        const real = state;
        if (view.pending === null) throw new Error('the human view shows no decision');
        ai = await agent.decide(view, view.pending, {
          budgetMs: DEFAULT_BUDGET_MS,
          now: () => clock,
          sample: (seed) => determinize(real, human, createRng(seed)),
        });
      } catch (e) {
        error = messageOf(e);
      }
      clock += 1;
      decisions.push({
        index,
        kind,
        turn: state.turn.number,
        step: state.turn.step,
        human: step.action,
        ai,
        humanText: describeAction(view, step.action),
        aiText: ai === null ? `(no answer: ${error ?? 'unknown'})` : describeAction(view, ai),
        agree: ai !== null && sameAction(ai, step.action),
        ...(error === undefined ? {} : { error }),
        before: state,
      });
    }
    const applied = applyAction(state, step.seat, step.action);
    if (!applied.ok) {
      return {
        ok: false,
        reason: `action ${index} (seat ${step.seat}, ${step.action.kind}) was refused: ${applied.error}; ${replayAt(game)}`,
      };
    }
    state = applied.state;
  }
  return { ok: true, decisions };
}

/** The name of an object the viewer can see, else its id. */
function nameOf(view: GameView, id: string): string {
  const pools = [view.battlefield, view.stack, view.exile];
  for (const seat of view.seats) pools.push(seat.graveyard, seat.command, seat.hand ?? []);
  for (const pool of pools) {
    const found = pool.find((o) => o.id === id);
    if (found !== undefined) return found.name;
  }
  return id;
}

/** The action in words: the AI's own summary, with the chosen cards named for a choice of cards. */
export function describeAction(view: GameView, action: Action): string {
  if (action.kind === 'chooseCards') {
    const names = action.objects.map((id) => nameOf(view, id));
    return `chooseCards ${names.length === 0 ? '(none)' : names.join(', ')}`;
  }
  return summarizeAction(view, action);
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
