/** Making a decision the pending one. It has its own module so that the modules `settle` uses can import it without a cycle. */
import type { NewDecision, PendingDecision } from '../state/decisions';
import type { GameState } from '../state/types';
import { turnControllerOf } from './turn-control';

/** Assigns the next decision id and makes the decision the pending one. */
export function setPending(state: GameState, decision: NewDecision): GameState {
  const id = `d${state.nextDecisionNumber}` as const;
  // CR 723.5: a decision of a player under another's control is asked of the controller, for them (a stand-in's or a search controller's `onBehalfOf` is kept).
  const by = turnControllerOf(state, decision.seat);
  const asked =
    by === null
      ? decision
      : {
          ...decision,
          seat: by,
          onBehalfOf: decision.onBehalfOf ?? decision.seat,
          control: decision.control ?? ('turn' as const),
        };
  return {
    ...state,
    nextDecisionNumber: state.nextDecisionNumber + 1,
    pending: { ...asked, id } as PendingDecision,
  };
}
