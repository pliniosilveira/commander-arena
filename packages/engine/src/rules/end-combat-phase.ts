/**
 * "If it's a combat phase, you may end the combat phase." (CR 724.2, Merciful Mandate): the `endCombatPhase` effect and the end of the phase it starts.
 *
 * The effect (CR 724.2a, 724.2b) makes the triggers that triggered before it waiting to be put on the stack cease to exist, exiles every other object on the stack, marks the resolving spell
 * to be exiled as it finishes resolving and asks the flow to end the phase (`TurnState.endingCombat`). Once the resolution is over, `endCombatPhaseNow` (CR 724.2c to 724.2f) checks state-based
 * actions with no priority given and no trigger put on the stack, ends the combat phase with the end of combat step skipped (so nothing triggers "at end of combat") and begins the next
 * phase, where what triggered meanwhile goes on the stack. At any time that is not a combat phase the effect does nothing (CR 724.2g).
 */
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { markExileOnResolve } from './exile-on-resolve';
import { checkStateBasedActions, evaluateGameEnd } from './sba';
import { collectTriggers } from './triggers';

/** CR 724.2a, 724.2b: what the effect does to the state, and the other objects on the stack, which the effect then exiles. Null when it is not a combat phase (CR 724.2g). */
export function beginEndingCombat(
  state: GameState,
  controller: number,
  source: ObjectId | null,
): { state: GameState; stackToExile: ObjectId[] } | null {
  if (state.turn.phase !== 'combat') return null;
  const others = state.stack.filter((id) => id !== source);
  const marked =
    source === null ? state : markExileOnResolve(state, [source], controller, source, true);
  return {
    state: { ...marked, pendingTriggers: [], turn: { ...marked.turn, endingCombat: true } },
    stackToExile: others,
  };
}

/** CR 724.2c: state-based actions are performed until none is left, with no trigger put on the stack; the triggers wait for the next phase. */
export function performStateBasedActionsOnly(input: GameState): {
  state: GameState;
  events: GameEvent[];
} {
  let state = input;
  const events: GameEvent[] = [];
  for (let guard = 0; guard < 10_000; guard += 1) {
    const r = checkStateBasedActions(state);
    state = collectTriggers(r.state, r.events);
    events.push(...r.events);
    const end = evaluateGameEnd(state);
    state = end.state;
    events.push(...end.events);
    if (state.result || !r.performed || r.decision) return { state, events };
  }
  throw new Error('State-based actions did not settle');
}
