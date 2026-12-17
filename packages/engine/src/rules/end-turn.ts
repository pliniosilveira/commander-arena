/**
 * "End the turn." (CR 724.1, Time Stop): the `endTheTurn` effect and the end of the turn it starts.
 *
 * The effect (CR 724.1a, 724.1b) makes the triggers that triggered before it waiting to be put on the stack cease to exist, exiles every other object on the stack, marks the resolving spell
 * to be exiled as it finishes resolving and asks the flow to end the turn (`TurnState.endingTurn`). Once the resolution is over, `endTurnNow` in the flow (CR 724.1c to 724.1f) checks
 * state-based actions with no priority given and no trigger put on the stack, ends the current phase and step (removing everything from combat), skips straight to the cleanup step with
 * no end step (so nothing triggers "at the beginning of the end step"), and there what triggered meanwhile goes on the stack before another cleanup step.
 */
import type { ObjectId } from '../ids';
import type { GameState } from '../state/types';
import { markExileOnResolve } from './exile-on-resolve';

/** CR 724.1a, 724.1b: what the effect does to the state, and the other objects on the stack, which the effect then exiles. */
export function beginEndingTurn(
  state: GameState,
  controller: number,
  source: ObjectId | null,
): { state: GameState; stackToExile: ObjectId[] } {
  const others = state.stack.filter((id) => id !== source);
  const marked =
    source === null ? state : markExileOnResolve(state, [source], controller, source, true);
  return {
    state: { ...marked, pendingTriggers: [], turn: { ...marked.turn, endingTurn: true } },
    stackToExile: others,
  };
}
