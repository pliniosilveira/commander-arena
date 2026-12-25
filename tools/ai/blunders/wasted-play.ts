// The second play detector of the blunder rate: a play that was wasted. `self-harm.ts` looks at the position right
// after the play; this one looks at the end of the turn, where damage has worn off and "until end of turn" is over.
//
// Two lines are played through the engine from the position of the play, to the start of the next turn:
//   with:    the agent makes its play and then plays the rest of the turn as it decides;
//   without: the agent makes the same later decisions, the play left out; where one no longer fits (an attack
//            with a creature the play had lost), it passes or attacks with nothing.
// The play is 'wasted' when the two end positions are the same except for what the play cost the agent (a card, a permanent, life). Examples: damage on
// a creature it does not kill, a fight that only loses the agent's creature, a pump spell on a creature that stays
// home.
//
// It errs one way only. The other seats pass at priority; when one of them has a real choice (a block, an optional
// trigger) the verdict is 'undecided', because that choice could make the play count. When the line without the
// play cannot be played to the end of the turn, it is 'undecided' too. Any difference between the two
// end positions that is not a plain loss of the agent counts as an effect. Which target would have been BEST is a
// judgment and is not made here: a spell that does something lasting to a poor target is not found.

import {
  type Action,
  type GameState,
  legalActionsForDecision,
  type SeatId,
} from '@commander-arena/engine';
import { type Budget, quietStep, step } from './combat-table.ts';
import { DEFAULT_STEPS, type Decide } from './detectors.ts';
import { type HarmFinding, isMana, onlyCost } from './self-harm.ts';

/** The answers of the agent in the rest of one turn before the detector gives up. */
const MAX_TURN_ACTIONS = 300;

const over = (state: GameState, turn: number): boolean =>
  state.result !== null || state.turn.number !== turn;

/** Another seat's decision: passes at priority, takes the only answer of a forced decision; null when it has a choice. */
function otherSeat(state: GameState, budget: Budget): GameState | null {
  const d = state.pending;
  if (d === null) return null;
  if (d.kind !== 'priority') {
    const answers = legalActionsForDecision(d).filter((a) => a.kind !== 'concede');
    if (answers.length > 1) return null;
  }
  return quietStep(state, budget);
}

type Found = HarmFinding & { readonly played: Action | null };

/**
 * Judges what the agent does at a priority decision of `seat` with an empty stack: 'self-harm' when the play only cost
 * something as soon as it resolved, 'wasted' when the turn ended the same without it.
 */
export async function wastedPlay(
  state: GameState,
  seat: SeatId,
  decide: Decide,
  steps: number = DEFAULT_STEPS,
): Promise<Found> {
  const start = state.pending;
  if (start?.kind !== 'priority' || start.seat !== seat || state.stack.length > 0)
    throw new Error(`seat ${seat} is not at priority with an empty stack`);
  const budget: Budget = { steps };
  const turn = state.turn.number;
  const undecided = (played: Action | null): Found => ({ kind: 'undecided', played });

  // With the play: the agent's own line to the end of the turn. `later` is what it did once the play had resolved.
  const later: Action[] = [];
  let played: Action | null = null;
  let resolved = false;
  let withPlay: GameState = state;
  for (let i = 0; !over(withPlay, turn); i += 1) {
    if (i >= MAX_TURN_ACTIONS) return undecided(played);
    const d = withPlay.pending;
    if (d === null) return undecided(played);
    let next: GameState | null;
    if (d.seat !== seat) {
      next = otherSeat(withPlay, budget);
    } else {
      const idle = d.kind === 'priority' && withPlay.stack.length === 0;
      if (idle && played !== null && !resolved) {
        resolved = true;
        const lost = onlyCost(state, withPlay, seat);
        if (lost !== null) return { kind: 'self-harm', lost, played };
      }
      const action = await decide(withPlay, seat);
      if (played === null) {
        if (idle && action.kind === 'pass') return { kind: 'pass', played: null };
        if (d.kind === 'priority' && action.kind !== 'pass' && !isMana(action)) played = action;
      }
      if (resolved) later.push(action);
      next = step(withPlay, seat, action, budget);
    }
    if (next === null) return undecided(played);
    withPlay = next;
  }
  if (played === null) return undecided(null);
  // A play that ends the game, or the turn, is not compared.
  if (withPlay.result !== null || !resolved) return { kind: 'fine', played };

  // Without the play: the same later decisions, from the position of the play. Any legal line of the agent will do
  // here (it only has to end no worse), so where a recorded decision does not fit, the agent stays quiet instead.
  let without: GameState = state;
  for (let i = 0; !over(without, turn); i += 1) {
    if (i >= MAX_TURN_ACTIONS) return undecided(played);
    const d = without.pending;
    if (d === null) return undecided(played);
    let next: GameState | null;
    if (d.seat !== seat) {
      next = otherSeat(without, budget);
    } else {
      const recorded = later[0];
      next = recorded === undefined ? null : step(without, seat, recorded, budget);
      if (next !== null) later.shift();
      else if (budget.cut === true) return undecided(played);
      else if (d.kind === 'priority') next = step(without, seat, { kind: 'pass' }, budget);
      else if (d.kind === 'declareAttackers')
        next = step(without, seat, { kind: 'declareAttackers', attacks: [] }, budget);
    }
    if (next === null) return undecided(played);
    without = next;
  }
  if (without.result !== null) return undecided(played);

  const lost = onlyCost(without, withPlay, seat);
  return lost === null ? { kind: 'fine', played } : { kind: 'wasted', lost, played };
}
