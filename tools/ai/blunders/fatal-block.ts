// The block detector of the blunder rate: a fatal block. The agent declares its blocks, and it is a blunder when
//   1. with that declaration the opponents make it lose the game in this combat, whatever it does after, and
//   2. another declaration of blocks survives the combat, whatever the opponents do.
// Both are proven by the search of `prove.ts`, through the engine, on the board as it stands (see its header for
// the scope). Proof 1 is strict: while the agent itself has a spell or an ability it could use, nothing is proven,
// since that may be how it meant to survive. Dying to an attack no block stops is 'doomed', not a blunder.

import type { Action, GameState, PriorityDecision, SeatId } from '@commander-arena/engine';
import { CombatTable } from './combat-table.ts';
import { DEFAULT_STEPS } from './detectors.ts';
import { after, type Budget, type Claim, prove, type Step } from './prove.ts';

export interface BlockFinding {
  /**
   * no-block: the action is no declaration of blockers. survives: the opponents cannot make the agent lose in this
   * combat. no-kill-found: no way to make it lose was found, and not every way was tried. doomed: it loses, and so
   * does every other block. fatal: it loses, and another block survives. undecided: a proof ran out of steps.
   */
  readonly kind: 'no-block' | 'survives' | 'no-kill-found' | 'doomed' | 'fatal' | 'undecided';
  /** For 'fatal': a declaration that survives the combat. */
  readonly saving?: Action;
  /** For 'fatal' and 'doomed': how the opponents win after the agent's blocks. */
  readonly line?: readonly Step[];
}

/** "`seat` loses the game before this combat is over." */
function diesInCombat(state: GameState, seat: SeatId, strict: boolean): Claim {
  const turn = state.turn.number;
  return {
    provers: new Set(state.seats.map((s) => s.id).filter((id) => id !== seat)),
    ...(strict
      ? {
          couldAnswer: (d: PriorityDecision) =>
            d.options.some((o) => o.kind === 'activate' || o.kind === 'castSpell'),
        }
      : {}),
    settled: (s) => {
      if (s.seats.find((x) => x.id === seat)?.hasLost === true) return true;
      if (s.result !== null) return s.result.kind === 'win' && s.result.winner !== seat;
      return s.turn.number !== turn || s.turn.phase !== 'combat' ? false : undefined;
    },
  };
}

/** Judges the declaration `action` of `seat` at its declare-blockers decision in `state`. */
export function fatalBlock(
  state: GameState,
  seat: SeatId,
  action: Action,
  steps: number = DEFAULT_STEPS,
): BlockFinding {
  const d = state.pending;
  if (d?.kind !== 'declareBlockers' || d.seat !== seat || action.kind !== 'declareBlockers')
    return { kind: 'no-block' };
  const table = new CombatTable();
  const blocked = after(state, seat, action);
  if (blocked === null) return { kind: 'undecided' };
  const first: Budget = { steps };
  const dies = prove(blocked, diesInCombat(state, seat, true), first, table);
  if (dies.verdict === 'no') return { kind: 'survives' };
  if (dies.verdict === 'unknown') return { kind: first.cut ? 'undecided' : 'no-kill-found' };

  // From the decision itself the agent is the one choosing: 'no' means one of its declarations survives.
  const any = prove(state, diesInCombat(state, seat, false), { steps }, table);
  if (any.verdict === 'unknown') return { kind: 'undecided' };
  if (any.verdict === 'yes') return { kind: 'doomed', line: dies.line };
  const saving = any.line[0]?.action;
  return { kind: 'fatal', line: dies.line, ...(saving === undefined ? {} : { saving }) };
}
