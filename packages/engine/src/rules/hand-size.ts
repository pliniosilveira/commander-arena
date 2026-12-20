/**
 * The size of a player's hand against a number (CR 402.1): "each opponent with no cards in hand", "an opponent has one or fewer cards in hand". A module of its own so that the
 * selectors (`select.ts`), the conditions of effects (`conditions.ts`) and the conditions of static abilities (`static-conditions.ts`) read it alike.
 */
import type { NumberComparison } from '../ast/types';
import type { SeatId } from '../ids';
import { getSeat, opponentsOf } from '../state/ops';
import type { GameState } from '../state/types';

/** Whether the hand of `seat` holds a number of cards that meets `compare` (CR 402.1: the cards a player holds). */
export function handSizeMeets(state: GameState, seat: SeatId, compare: NumberComparison): boolean {
  const n = getSeat(state, seat).hand.length;
  return compare.cmp === 'atLeast'
    ? n >= compare.value
    : compare.cmp === 'atMost'
      ? n <= compare.value
      : n === compare.value;
}

/** Whether some opponent of `controller` still in the game (CR 102.2, 800.4a) has a hand that meets `compare`, each hand counted on its own. */
export function opponentHandSizeHolds(
  state: GameState,
  controller: SeatId,
  compare: NumberComparison,
): boolean {
  return opponentsOf(state, controller).some((seat) => handSizeMeets(state, seat, compare));
}
