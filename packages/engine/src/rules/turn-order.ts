// Aeon Engine: "Reverse the game's turn order." No Comprehensive Rule says what reversing does; the basis is the card text and its rulings of 2019-08-23, on top of the
// default order of CR 103.1 (it begins with the starting player and proceeds clockwise).
//
// The effect only flips `GameState.turnOrderReversed`. Everything that is "in turn order" reads it through the helpers of `state/ops.ts` (`turnOrderStep`, `seatAfter`,
// `turnOrderRank`, `seatsInOrder`, `apnapOrder`), when it happens: who receives priority next (CR 117.3d), the order of simultaneous choices and trigger placement (CR 101.4,
// 603.3b), who the monarch or the initiative goes to when its holder leaves (CR 725.4, 726.4), the next normal turn (ruling: counted from the last player who took a normal turn,
// the pending extra turns untouched) and the order of "each opponent".

import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';

/**
 * Reverses the turn order (rulings of 2019-08-23): the order goes the other way, and reversing it again gives the default order back, which removes the key so that a game
 * reversed twice is, field for field, the game never reversed. With two players left it has no noticeable effect (the helpers give the same answer at two seats).
 */
export function reverseTurnOrder(state: GameState): {
  readonly state: GameState;
  readonly events: GameEvent[];
} {
  if (state.turnOrderReversed === true) {
    const { turnOrderReversed: _default, ...rest } = state;
    return { state: rest, events: [{ kind: 'turnOrderReversed', reversed: false }] };
  }
  return {
    state: { ...state, turnOrderReversed: true },
    events: [{ kind: 'turnOrderReversed', reversed: true }],
  };
}
