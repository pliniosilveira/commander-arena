// The second block detector of the blunder rate: a dominated block. The agent declares its blocks, and it is a
// blunder when another declaration ends the turn exactly the same, except that the agent keeps more with it: a
// creature that died, a card, life. Nothing is weighed: every other part of the game must be equal (`onlyCost` of
// self-harm.ts), so a block that kills an attacker, or one that saves life at the price of a creature, never
// dominates and is never dominated by it.
//
// Both turns are played through the engine to their end. The agent answers its own decisions in both, every other
// seat passes, and a line in which another seat has a real choice (how to divide the damage among two blockers) is
// not compared. The other declarations tried differ from the agent's in one block: one block dropped, one blocker
// replaced by a creature that does not block, one such creature added on an attacker nothing blocks.

import {
  type Action,
  type DeclareBlockersDecision,
  type GameState,
  legalActionsForDecision,
  type SeatId,
} from '@commander-arena/engine';
import { type Budget, quietStep, step } from './combat-table.ts';
import { DEFAULT_STEPS, type Decide } from './detectors.ts';
import { onlyCost } from './self-harm.ts';

export interface DominatedFinding {
  /**
   * no-block: the action is no declaration of blockers. none-found: none of the declarations tried is better.
   * dominated: one is. undecided: the agent's own line could not be followed to the end of the turn.
   */
  readonly kind: 'no-block' | 'none-found' | 'dominated' | 'undecided';
  /** For 'dominated': the better declaration, and what the agent lost by not making it. */
  readonly better?: Action;
  readonly lost?: readonly string[];
}

type Block = Extract<Action, { kind: 'declareBlockers' }>['blocks'][number];

/** The decisions one turn may take before the detector gives up. */
const MAX_TURN_ACTIONS = 300;
/** The most other declarations tried for one position. */
const MAX_ALTERNATIVES = 24;

/** The end of the turn after `blocks`; null when it cannot be followed or another seat has a real choice. */
async function turnEnd(
  state: GameState,
  seat: SeatId,
  blocks: readonly Block[],
  decide: Decide,
  budget: Budget,
): Promise<GameState | null> {
  const turn = state.turn.number;
  let at = step(state, seat, { kind: 'declareBlockers', blocks: [...blocks] }, budget);
  for (let i = 0; at !== null && i < MAX_TURN_ACTIONS; i += 1) {
    if (at.result !== null) return null;
    if (at.turn.number !== turn) return at;
    const d = at.pending;
    if (d === null) return null;
    if (d.seat === seat) at = step(at, seat, await decide(at, seat), budget);
    else if (d.kind === 'priority') at = quietStep(at, budget);
    else if (legalActionsForDecision(d).filter((a) => a.kind !== 'concede').length > 1) return null;
    else at = quietStep(at, budget);
  }
  return null;
}

/** The declarations one block away from `blocks`. */
function alternatives(d: DeclareBlockersDecision, blocks: readonly Block[]): Block[][] {
  const busy = new Set(blocks.map((b) => b.blocker));
  const idle = d.candidates.filter((c) => !busy.has(c.blocker));
  const blocked = new Set(blocks.map((b) => b.attacker));
  const all: Block[][] = [];
  for (const [i, b] of blocks.entries()) {
    const rest = blocks.filter((_, j) => j !== i);
    all.push(rest);
    for (const c of idle) {
      if (c.canBlock.includes(b.attacker))
        all.push([...rest, { blocker: c.blocker, attacker: b.attacker }]);
    }
  }
  for (const c of idle) {
    for (const attacker of c.canBlock) {
      if (!blocked.has(attacker)) all.push([...blocks, { blocker: c.blocker, attacker }]);
    }
  }
  return all.slice(0, MAX_ALTERNATIVES);
}

/** Judges the declaration `action` of `seat` at its declare-blockers decision in `state`. */
export async function dominatedBlock(
  state: GameState,
  seat: SeatId,
  action: Action,
  decide: Decide,
  steps: number = DEFAULT_STEPS,
): Promise<DominatedFinding> {
  const d = state.pending;
  if (d?.kind !== 'declareBlockers' || d.seat !== seat || action.kind !== 'declareBlockers')
    return { kind: 'no-block' };
  const budget: Budget = { steps };
  const mine = await turnEnd(state, seat, action.blocks, decide, budget);
  if (mine === null) return { kind: 'undecided' };
  for (const blocks of alternatives(d, action.blocks)) {
    const other = await turnEnd(state, seat, blocks, decide, budget);
    if (other === null) continue;
    const lost = onlyCost(other, mine, seat);
    if (lost !== null)
      return { kind: 'dominated', better: { kind: 'declareBlockers', blocks }, lost };
  }
  return { kind: 'none-found' };
}
