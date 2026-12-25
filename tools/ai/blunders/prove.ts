// The proof search of the blunder detectors (tools/ai/blunders/detectors.ts): is a claim about a position forced, by the
// rules alone? Every step goes through the engine's `applyAction`, so flying, menace, first strike, deathtouch, trample,
// lifelink and every trigger are resolved by the rules code. Nothing here is an estimate, and no agent plays anything:
// the provers try each of their answers, and the claim holds only when it holds against every answer of the others.
//
// The scope of a proof, the same for every claim: combat on the board as it stands. At priority every player passes,
// so no spell is cast and no ability is activated by anyone. A claim is proven against a seat only while that seat had
// nothing else to do that it could be expected to know of: when a seat the claim must hold against could answer in a
// way the claim names (`Claim.couldAnswer`: an ability of a permanent, which is on the board for all to see, or a spell
// of the agent's own hand), the proof is not complete and answers 'unknown'. A spell in an opponent's hand is not on
// the board, and a detector must not call an agent wrong for a card it could not see. Combat damage is divided by the
// engine's default division (lethal to each blocker in order, the rest tramples over), which is the most damage a
// player can be dealt; any other decision is answered in each way the engine lists.
//
// The search is exhaustive where it must be and guided where it can be. Blocks are tried in the order the combat table
// suggests (combat-table.ts: each blocker against each attacker, measured by the engine with every trigger), so the
// block that settles a line is usually the first one played. One search is not exhaustive: when a prover declares
// blockers and has more than `SMALL` declarations, only the table's suggestions are tried, and a claim that then fails
// is 'unknown', never 'no'.
//
// The answer has three values. 'unknown' is given whenever the search could not be complete: it ran out of steps, or a
// player had more declarations than were tried. A detector never reports a blunder on 'unknown'.

import {
  type Action,
  applyAction,
  type GameState,
  legalActionsForDecision,
  type PriorityDecision,
  type SeatId,
} from '@commander-arena/engine';
import { type Budget, CombatTable } from './combat-table.ts';
import { attackDeclarations, blockDeclarations, type Options } from './declarations.ts';

export type { Budget };

export type Verdict = 'yes' | 'no' | 'unknown';

export interface Claim {
  /** The seats that try to make the claim true; every other seat tries to make it false. */
  readonly provers: ReadonlySet<SeatId>;
  /** True or false once the position settles the claim, undefined while the game must go on. */
  readonly settled: (state: GameState) => boolean | undefined;
  /**
   * At a priority decision of a seat that is not a prover: true when that seat has an answer other than passing that
   * may defeat the claim. The proof does not try it, so the claim is then not proven. Absent: passing is all there is.
   */
  readonly couldAnswer?: (d: PriorityDecision) => boolean;
}

/** The most block declarations of a prover that are all tried; with more, only the combat table's suggestions are. */
export const SMALL = 64;

export interface Step {
  readonly seat: SeatId;
  readonly action: Action;
}

export interface Proof {
  readonly verdict: Verdict;
  /** For 'yes': one line of play that shows it (the provers' answers, and one answer of the others at each of their decisions). */
  readonly line: readonly Step[];
}

const PASS: Action = { kind: 'pass' };

function* chain(first: Iterable<Action>, rest: Iterable<Action>): Generator<Action> {
  yield* first;
  yield* rest;
}

/** The answers the search tries at the pending decision of `state`. */
function optionsOf(state: GameState, claim: Claim, budget: Budget, table: CombatTable): Options {
  const d = state.pending;
  if (d === null) return { actions: [], complete: false };
  const proving = claim.provers.has(d.seat);
  if (d.kind === 'priority') {
    const answer = !proving && claim.couldAnswer?.(d) === true;
    return { actions: [PASS], complete: !answer };
  }
  if (d.kind === 'declareAttackers') return attackDeclarations(d);
  if (d.kind === 'declareBlockers') {
    const all = blockDeclarations(state, d);
    // A seat the claim must hold against blocks to stop it, here to keep its life: its best guess first, then the rest.
    if (!proving) return { ...all, actions: chain(table.defence(state, d, budget), all.actions) };
    const guesses = table.kills(state, d, budget);
    return (all.count ?? 0) <= SMALL
      ? { ...all, actions: chain(guesses, all.actions) }
      : { actions: guesses, complete: false };
  }
  return {
    actions: legalActionsForDecision(d).filter((a) => a.kind !== 'concede'),
    complete: true,
  };
}

/** Whether `claim` is forced from `state` (see the header). `table` is shared by the proofs about one position. */
export function prove(
  state: GameState,
  claim: Claim,
  budget: Budget,
  table: CombatTable = new CombatTable(),
): Proof {
  const settled = claim.settled(state);
  if (settled !== undefined) return { verdict: settled ? 'yes' : 'no', line: [] };
  const d = state.pending;
  if (d === null) return { verdict: 'unknown', line: [] };
  const proving = claim.provers.has(d.seat);
  const { actions, complete } = optionsOf(state, claim, budget, table);
  let open = !complete;
  let accepted = 0;
  let last: Proof | null = null;
  for (const action of actions) {
    if (budget.steps <= 0) {
      budget.cut = true;
      return { verdict: 'unknown', line: [] };
    }
    budget.steps -= 1;
    const applied = applyAction(state, d.seat, action);
    if (!applied.ok) continue;
    accepted += 1;
    const sub = prove(applied.state, claim, budget, table);
    const here: Proof = { verdict: sub.verdict, line: [{ seat: d.seat, action }, ...sub.line] };
    // One answer is enough for the side it favours: a prover's 'yes', another seat's 'no'.
    if (sub.verdict === (proving ? 'yes' : 'no')) return here;
    if (sub.verdict === 'unknown') open = true;
    else last = here;
  }
  if (open || accepted === 0 || last === null) return { verdict: 'unknown', line: [] };
  // Every answer was tried and none favoured the side that chose.
  return proving ? { verdict: 'no', line: [] } : last;
}

/** `state` after `action` of `seat`, or null when the engine refuses it. */
export function after(state: GameState, seat: SeatId, action: Action): GameState | null {
  const applied = applyAction(state, seat, action);
  return applied.ok ? applied.state : null;
}
