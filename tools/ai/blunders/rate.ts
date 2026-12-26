// The work of tools/ai/blunder-rate.ts: collect positions, ask each agent the same positions, and count what the
// detectors prove (detectors.ts). A position is one decision, never a game: two agents that differ stop facing the
// same decisions after their first different move, so only the single decision compares them fairly.

import {
  type Agent,
  DEFAULT_BUDGET_MS,
  MATCH_LIMITS,
  runGame,
  summarizeAction,
} from '@commander-arena/ai';
import {
  type Action,
  applyAction,
  createRng,
  type DeckConfig,
  determinize,
  type GameState,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import {
  DEFAULT_STEPS,
  type Decide,
  type LethalFinding,
  missedLethal,
  type SuicideFinding,
  suicidalAttack,
} from './detectors.ts';
import { type DominatedFinding, dominatedBlock } from './dominated-block.ts';
import { type BlockFinding, fatalBlock } from './fatal-block.ts';
import type { HarmFinding } from './self-harm.ts';
import { type WasteFinding, wastedAttack } from './wasted.ts';
import { wastedPlay } from './wasted-play.ts';

/**
 * One decision of a game. 'attack': a seat about to declare its own attackers, with at least one creature that can
 * attack. 'play': a seat at priority with an empty stack, where the player of the game cast a spell, activated an
 * ability that is not a mana ability, or played a land.
 */
export interface Position {
  readonly kind: 'attack' | 'block' | 'play';
  /** Where it comes from, for the report: "game 3 (seed 4), turn 9". */
  readonly label: string;
  readonly state: GameState;
  readonly seat: SeatId;
}

export interface AgentFactory {
  readonly label: string;
  readonly create: (seed: number) => Agent;
}

function isAttackPosition(state: GameState): boolean {
  const d = state.pending;
  return (
    d?.kind === 'declareAttackers' &&
    d.attackingPlayer === undefined &&
    d.chosenBy === undefined &&
    d.candidates.length > 0
  );
}

/** The agent blocks for itself, with at least one creature that can. */
function isBlockPosition(state: GameState): boolean {
  const d = state.pending;
  return d?.kind === 'declareBlockers' && d.defender === undefined && d.candidates.length > 0;
}

function isPlay(state: GameState, action: Action): boolean {
  return (
    state.pending?.kind === 'priority' &&
    state.stack.length === 0 &&
    (action.kind === 'castSpell' || action.kind === 'activate' || action.kind === 'playLand')
  );
}

/**
 * The attack and play positions of `games` games played by `player` in every seat: game `i` has the seed `seed + i` and the
 * deck `decks[i % decks.length]` in both seats.
 */
export async function collectPositions(options: {
  readonly decks: readonly DeckConfig[];
  readonly player: AgentFactory;
  readonly games: number;
  readonly seed: number;
  readonly limits?: { readonly maxTurns: number; readonly maxActions: number };
  readonly onGame?: (game: number, positions: number) => void;
}): Promise<Position[]> {
  const positions: Position[] = [];
  for (let game = 0; game < options.games; game += 1) {
    const deck = options.decks[game % options.decks.length];
    if (deck === undefined) throw new Error('no deck to play');
    const seed = options.seed + game;
    await runGame(
      { seed, decks: [deck, deck], settings: { freeFirstMulligan: true } },
      [options.player.create(2 * seed), options.player.create(2 * seed + 1)],
      {
        ...(options.limits ?? MATCH_LIMITS),
        onAction: (step) => {
          const kind = isAttackPosition(step.before)
            ? 'attack'
            : isBlockPosition(step.before)
              ? 'block'
              : isPlay(step.before, step.action)
                ? 'play'
                : null;
          if (kind === null) return;
          positions.push({
            kind,
            label: `game ${game} (seed ${seed}), turn ${step.before.turn.number}`,
            state: step.before,
            seat: step.seat,
          });
        },
      },
    );
    options.onGame?.(game, positions.length);
  }
  return positions;
}

/** `agent` as the detectors ask it: its view of the real state, and samples that hide what it cannot see. */
export function decideWith(agent: Agent): Decide {
  let decisions = 0;
  return async (state, seat) => {
    const view = getView(state, seat);
    if (view.pending === null) throw new Error(`seat ${seat} has no decision`);
    decisions += 1;
    return agent.decide(view, view.pending, {
      budgetMs: DEFAULT_BUDGET_MS,
      now: () => decisions,
      sample: (seed) => determinize(state, seat, createRng(seed)),
    });
  };
}

/** What one agent did at one position, and what the detectors prove about it. */
export interface Row {
  /** The declaration in words, or the reason there is none. */
  readonly summary: string;
  readonly lethal: LethalFinding['kind'] | 'error';
  readonly suicide: SuicideFinding['kind'] | 'error';
  readonly waste: WasteFinding['kind'] | 'error';
  /** For a blunder: the line that proves it, in words. */
  readonly proof?: string;
}

/** A new agent is asked the position, as the blunder suite asks: nothing it learned in an earlier turn is used. */
export function judge(
  position: Position,
  factory: AgentFactory,
  steps: number = DEFAULT_STEPS,
): Promise<Row> {
  return judgeWith(position, decideWith(factory.create(1)), steps);
}

/** `judge` for any source of answers: an agent, or the recorded actions of a report (`check-report.ts`). */
/** The seeds of `otherDeals`. */
const DEAL_SEEDS = [7001, 7002] as const;

/**
 * The position as `seat` could also be in: what it sees stays, and the cards it cannot see (the libraries, the other
 * hands) are dealt again, twice. A proof plays the real cards, so it can run through one the agent cannot know (the
 * top of a library that a trigger exiles). A blunder counts only when it is proven on these deals too.
 */
export const otherDeals = (state: GameState, seat: SeatId): GameState[] =>
  DEAL_SEEDS.map((s) => determinize(state, seat, createRng(s)));

/** Whether `again` gives `verdict` on every other deal of the position. */
async function onEveryDeal<T>(
  state: GameState,
  seat: SeatId,
  verdict: T,
  again: (deal: GameState) => T | Promise<T>,
): Promise<boolean> {
  for (const deal of otherDeals(state, seat)) {
    try {
      if ((await again(deal)) !== verdict) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/** What a verdict becomes when it does not hold on the other deals. */
const HIDDEN = 'it depends on cards the agent cannot see';

export async function judgeWith(
  position: Position,
  decide: Decide,
  steps: number = DEFAULT_STEPS,
): Promise<Row> {
  const { state, seat } = position;
  const view = getView(state, seat);
  let action: Action;
  try {
    action = await decide(state, seat);
  } catch (error) {
    return {
      summary: `threw: ${String(error)}`,
      lethal: 'error',
      suicide: 'error',
      waste: 'error',
    };
  }
  const summary = summarizeAction(view, action);
  if (action.kind !== 'declareAttackers' || !applyAction(state, seat, action).ok)
    return { summary: `refused: ${summary}`, lethal: 'error', suicide: 'error', waste: 'error' };
  const lethal = missedLethal(state, seat, action, steps);
  const suicide = await suicidalAttack(state, seat, action, decide, steps);
  const waste = await wastedAttack(state, seat, action, decide, steps);
  const name = (id: string) => view.battlefield.find((o) => o.id === id)?.name ?? id;
  const lostText = waste.lost
    ?.map((l) => `${name(l.attacker)} dies to ${l.blockers.map(name).join(' and ')} for nothing`)
    .join('; ');
  const kills = suicide.line
    ?.filter((s) => s.action.kind === 'declareAttackers')
    .map((s) => `seat ${s.seat} then kills: ${summarizeAction(getView(state, s.seat), s.action)}`)
    .join('; ');
  const parts = [
    lethal.winning === undefined ? undefined : `wins: ${summarizeAction(view, lethal.winning)}`,
    kills,
    waste.kind === 'wasted' ? lostText : undefined,
  ].filter((part) => part !== undefined && part !== '');
  const proof = parts.length === 0 ? undefined : parts.join('; ');
  // A blunder must be one on the cards the agent sees: proven again with the hidden cards dealt differently.
  const lethalHolds =
    lethal.kind !== 'missed' ||
    (await onEveryDeal(
      state,
      seat,
      'missed',
      (deal) => missedLethal(deal, seat, action, steps).kind,
    ));
  const suicideHolds =
    suicide.kind !== 'suicidal' ||
    (await onEveryDeal(
      state,
      seat,
      'suicidal',
      async (deal) => (await suicidalAttack(deal, seat, action, decide, steps)).kind,
    ));
  const wasteHolds =
    waste.kind !== 'wasted' ||
    (await onEveryDeal(
      state,
      seat,
      'wasted',
      async (deal) => (await wastedAttack(deal, seat, action, decide, steps)).kind,
    ));
  const hidden = lethalHolds && suicideHolds && wasteHolds ? undefined : HIDDEN;
  const notes = [proof, hidden].filter((n) => n !== undefined).join('; ');
  return {
    summary,
    lethal: lethalHolds ? lethal.kind : 'undecided',
    suicide: suicideHolds ? suicide.kind : 'undecided',
    waste: wasteHolds ? waste.kind : 'undecided',
    ...(notes === '' ? {} : { proof: notes }),
  };
}

export type Tally = Readonly<Record<string, number>>;

/** How often each verdict of `key` was given. */
export function tally(rows: readonly Row[], key: 'lethal' | 'suicide' | 'waste'): Tally {
  const out: Record<string, number> = {};
  for (const row of rows) out[row[key]] = (out[row[key]] ?? 0) + 1;
  return out;
}

const n = (t: Tally, ...kinds: string[]): number => kinds.reduce((sum, k) => sum + (t[k] ?? 0), 0);

/** The table of the report: one column for each agent, the same positions in every column. */
export function formatRates(
  labels: readonly string[],
  rowsByAgent: readonly (readonly Row[])[],
): string {
  const lethal = rowsByAgent.map((rows) => tally(rows, 'lethal'));
  const suicide = rowsByAgent.map((rows) => tally(rows, 'suicide'));
  const waste = rowsByAgent.map((rows) => tally(rows, 'waste'));
  const lines: [string, number[]][] = [
    ['Missed lethal', []],
    ['  positions with a proven win', lethal.map((t) => n(t, 'taken', 'missed'))],
    ['  win taken', lethal.map((t) => n(t, 'taken'))],
    ['  WIN MISSED', lethal.map((t) => n(t, 'missed'))],
    ['  undecided (not proven)', lethal.map((t) => n(t, 'undecided'))],
    ['Suicidal attack', []],
    [
      '  positions where it attacked',
      suicide.map((t) =>
        n(t, 'safe', 'no-kill-found', 'doomed', 'saved-later', 'suicidal', 'undecided'),
      ),
    ],
    ['  safe', suicide.map((t) => n(t, 'safe'))],
    ['  no kill found (too many blocks to try all)', suicide.map((t) => n(t, 'no-kill-found'))],
    ['  dead on board either way', suicide.map((t) => n(t, 'doomed'))],
    ['  saved by its play after combat', suicide.map((t) => n(t, 'saved-later'))],
    ['  SUICIDAL', suicide.map((t) => n(t, 'suicidal'))],
    ['  undecided (not proven)', suicide.map((t) => n(t, 'undecided'))],
    ['Attacker lost for nothing', []],
    ['  LOST FOR NOTHING', waste.map((t) => n(t, 'wasted'))],
    ['  free kill offered, blockers had other uses', waste.map((t) => n(t, 'offered'))],
    ['  undecided (not proven)', waste.map((t) => n(t, 'undecided'))],
    ['Agent errors', lethal.map((t) => n(t, 'error'))],
  ];
  const width = Math.max(...lines.map(([name]) => name.length)) + 2;
  const column = Math.max(10, ...labels.map((l) => l.length + 2));
  const head = ''.padEnd(width) + labels.map((l) => l.padStart(column)).join('');
  return [
    head,
    ...lines.map(
      ([name, values]) =>
        name.padEnd(width) + values.map((v) => String(v).padStart(column)).join(''),
    ),
  ].join('\n');
}

/** The positions where some agent made a proven blunder, one block each, with what every agent did there. */
export function formatCases(
  labels: readonly string[],
  positions: readonly Position[],
  rowsByAgent: readonly (readonly Row[])[],
): string {
  const blocks: string[] = [];
  for (const [i, position] of positions.entries()) {
    const rows = rowsByAgent.map((r) => r[i]);
    if (
      !rows.some(
        (r) => r?.lethal === 'missed' || r?.suicide === 'suicidal' || r?.waste === 'wasted',
      )
    )
      continue;
    blocks.push(
      [
        `${position.label}, seat ${position.seat}`,
        ...rows.map((r, a) =>
          r === undefined
            ? ''
            : `  ${labels[a]}: ${r.summary} -> lethal ${r.lethal}, attack ${r.suicide}, attackers ${r.waste}${r.proof === undefined ? '' : ` (${r.proof})`}`,
        ),
      ].join('\n'),
    );
  }
  return blocks.join('\n');
}

/** What one agent did at one play position, and what the detector proves about it. */
export interface PlayRow {
  readonly summary: string;
  readonly harm: HarmFinding['kind'] | 'error';
  /** For a blunder: what the play cost, in words. */
  readonly proof?: string;
  /** For 'undecided': what stopped the proof. */
  readonly why?: string;
}

/** A new agent is asked the play position and plays on until its play has resolved. */
export function judgePlay(
  position: Position,
  factory: AgentFactory,
  steps: number = DEFAULT_STEPS,
): Promise<PlayRow> {
  return judgePlayWith(position, decideWith(factory.create(1)), steps);
}

/** `judgePlay` for any source of answers. */
export async function judgePlayWith(
  position: Position,
  decide: Decide,
  steps: number = DEFAULT_STEPS,
): Promise<PlayRow> {
  const { state, seat } = position;
  try {
    const found = await wastedPlay(state, seat, decide, steps);
    const summary =
      found.played === null ? 'no play' : summarizeAction(getView(state, seat), found.played);
    if (
      (found.kind === 'self-harm' || found.kind === 'wasted') &&
      !(await onEveryDeal(
        state,
        seat,
        found.kind,
        async (deal) => (await wastedPlay(deal, seat, decide, steps)).kind,
      ))
    )
      return { summary, harm: 'undecided', why: HIDDEN };
    return {
      summary,
      harm: found.kind,
      ...(found.lost === undefined ? {} : { proof: `only cost: ${found.lost.join(', ')}` }),
      ...(found.why === undefined ? {} : { why: found.why }),
    };
  } catch (error) {
    return { summary: `threw: ${String(error)}`, harm: 'error' };
  }
}

/** The table of the play positions: one column for each agent. */
export function formatPlays(
  labels: readonly string[],
  rowsByAgent: readonly (readonly PlayRow[])[],
): string {
  const count = (rows: readonly PlayRow[], ...kinds: string[]) =>
    rows.filter((r) => kinds.includes(r.harm)).length;
  // What stopped the proofs, most common first.
  const whys = rowsByAgent.flatMap((rows) =>
    rows.flatMap((r) => (r.harm === 'undecided' && r.why !== undefined ? [r.why] : [])),
  );
  const reasons = [...new Set(whys)].sort(
    (x, y) =>
      whys.filter((w) => w === y).length - whys.filter((w) => w === x).length || (x < y ? -1 : 1),
  );
  const lines: [string, number[]][] = [
    ['Play that did nothing for the agent', []],
    [
      '  positions where it made a play',
      rowsByAgent.map((r) => count(r, 'fine', 'self-harm', 'wasted', 'undecided')),
    ],
    ['  ONLY COST SOMETHING', rowsByAgent.map((r) => count(r, 'self-harm'))],
    ['  WASTED BY THE END OF THE TURN', rowsByAgent.map((r) => count(r, 'wasted'))],
    ['  undecided (no proof either way)', rowsByAgent.map((r) => count(r, 'undecided'))],
    ...reasons.map((why): [string, number[]] => [
      `    ${why}`,
      rowsByAgent.map((rows) => rows.filter((r) => r.harm === 'undecided' && r.why === why).length),
    ]),
    ['  agent errors', rowsByAgent.map((r) => count(r, 'error'))],
  ];
  const width = Math.max(...lines.map(([name]) => name.length)) + 2;
  const column = Math.max(10, ...labels.map((l) => l.length + 2));
  return lines
    .map(
      ([name, values]) =>
        name.padEnd(width) + values.map((v) => String(v).padStart(column)).join(''),
    )
    .join('\n');
}

/** The play positions where some agent made a play that only cost it something. */
export function formatPlayCases(
  labels: readonly string[],
  positions: readonly Position[],
  rowsByAgent: readonly (readonly PlayRow[])[],
): string {
  const blocks: string[] = [];
  for (const [i, position] of positions.entries()) {
    const rows = rowsByAgent.map((r) => r[i]);
    if (!rows.some((r) => r?.harm === 'self-harm' || r?.harm === 'wasted')) continue;
    blocks.push(
      [
        `${position.label}, seat ${position.seat}`,
        ...rows.map((r, a) =>
          r === undefined
            ? ''
            : `  ${labels[a]}: ${r.summary} -> ${r.harm}${r.proof === undefined ? '' : ` (${r.proof})`}`,
        ),
      ].join('\n'),
    );
  }
  return blocks.join('\n');
}

/** What one agent declared at one block position, and what the detector proves about it. */
export interface BlockRow {
  readonly summary: string;
  readonly block: BlockFinding['kind'] | 'error';
  /** Whether another block ends the turn the same with more left for the agent. */
  readonly dominated: DominatedFinding['kind'] | 'error';
  /** For a blunder: how the opponents win, and the block that survives, in words. */
  readonly proof?: string;
}

/** A new agent is asked the block position. */
export function judgeBlock(
  position: Position,
  factory: AgentFactory,
  steps: number = DEFAULT_STEPS,
): Promise<BlockRow> {
  return judgeBlockWith(position, decideWith(factory.create(1)), steps);
}

/** `judgeBlock` for any source of answers. */
export async function judgeBlockWith(
  position: Position,
  decide: Decide,
  steps: number = DEFAULT_STEPS,
): Promise<BlockRow> {
  const { state, seat } = position;
  const view = getView(state, seat);
  let action: Action;
  try {
    action = await decide(state, seat);
  } catch (error) {
    return { summary: `threw: ${String(error)}`, block: 'error', dominated: 'error' };
  }
  const summary = summarizeAction(view, action);
  if (action.kind !== 'declareBlockers' || !applyAction(state, seat, action).ok)
    return { summary: `refused: ${summary}`, block: 'error', dominated: 'error' };
  const found = fatalBlock(state, seat, action, steps);
  let beaten: DominatedFinding;
  try {
    beaten = await dominatedBlock(state, seat, action, decide, steps);
  } catch {
    beaten = { kind: 'undecided' };
  }
  const proofs = [
    found.kind === 'fatal' && found.saving !== undefined
      ? `survives with: ${summarizeAction(view, found.saving)}`
      : '',
    beaten.kind === 'dominated' && beaten.better !== undefined
      ? `better: ${summarizeAction(view, beaten.better)}, which keeps ${(beaten.lost ?? []).join(', ')}`
      : '',
  ].filter((p) => p !== '');
  const fatalHolds =
    found.kind !== 'fatal' ||
    (await onEveryDeal(state, seat, 'fatal', (deal) => fatalBlock(deal, seat, action, steps).kind));
  const beatenHolds =
    beaten.kind !== 'dominated' ||
    (await onEveryDeal(
      state,
      seat,
      'dominated',
      async (deal) => (await dominatedBlock(deal, seat, action, decide, steps)).kind,
    ));
  if (!fatalHolds || !beatenHolds) proofs.push(HIDDEN);
  return {
    summary,
    block: fatalHolds ? found.kind : 'undecided',
    dominated: beatenHolds ? beaten.kind : 'undecided',
    ...(proofs.length === 0 ? {} : { proof: proofs.join('; ') }),
  };
}

/** The table of the block detector, one column per agent. */
export function formatBlocks(
  labels: readonly string[],
  rowsByAgent: readonly (readonly BlockRow[])[],
): string {
  const count = (rows: readonly BlockRow[], ...kinds: string[]) =>
    rows.filter((r) => kinds.includes(r.block)).length;
  const beaten = (rows: readonly BlockRow[], kind: string) =>
    rows.filter((r) => r.dominated === kind).length;
  const lines: [string, number[]][] = [
    ['Fatal block', []],
    [
      '  positions where it lost in the combat',
      rowsByAgent.map((r) => count(r, 'fatal', 'doomed')),
    ],
    ['  FATAL (another block survives)', rowsByAgent.map((r) => count(r, 'fatal'))],
    ['  doomed (no block survives)', rowsByAgent.map((r) => count(r, 'doomed'))],
    ['  survives', rowsByAgent.map((r) => count(r, 'survives'))],
    ['  no kill found (not every way tried)', rowsByAgent.map((r) => count(r, 'no-kill-found'))],
    ['  undecided (step limit)', rowsByAgent.map((r) => count(r, 'undecided'))],
    ['  agent errors', rowsByAgent.map((r) => count(r, 'error'))],
    ['Dominated block', []],
    ['  DOMINATED (another block keeps more)', rowsByAgent.map((r) => beaten(r, 'dominated'))],
    ['  none found', rowsByAgent.map((r) => beaten(r, 'none-found'))],
    ['  undecided', rowsByAgent.map((r) => beaten(r, 'undecided'))],
  ];
  const width = Math.max(...lines.map(([name]) => name.length)) + 2;
  const column = Math.max(10, ...labels.map((l) => l.length + 2));
  return lines
    .map(
      ([name, values]) =>
        name.padEnd(width) + values.map((v) => String(v).padStart(column)).join(''),
    )
    .join('\n');
}

/** The block positions where some agent made a fatal or a dominated block. */
export function formatBlockCases(
  labels: readonly string[],
  positions: readonly Position[],
  rowsByAgent: readonly (readonly BlockRow[])[],
): string {
  const blocks: string[] = [];
  for (const [i, position] of positions.entries()) {
    const rows = rowsByAgent.map((r) => r[i]);
    if (!rows.some((r) => r?.block === 'fatal' || r?.dominated === 'dominated')) continue;
    blocks.push(
      [
        `${position.label}, seat ${position.seat}`,
        ...rows.map((r, a) =>
          r === undefined
            ? ''
            : `  ${labels[a]}: ${r.summary} -> ${r.block}, ${r.dominated}${r.proof === undefined ? '' : ` (${r.proof})`}`,
        ),
      ].join('\n'),
    );
  }
  return blocks.join('\n');
}
