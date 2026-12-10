/** Ending the combat phase (CR 724.2c): state-based actions with no trigger put on the stack. Kept apart from `end-combat-phase.ts`, which `effects.ts` imports, to avoid an import cycle. */
import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { checkStateBasedActions, evaluateGameEnd } from './sba';
import { collectTriggers } from './triggers';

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
