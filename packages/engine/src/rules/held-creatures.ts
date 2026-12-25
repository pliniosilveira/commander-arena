/** "Creatures that player controls don't untap during the player's next untap step" (Pollen Lullaby, CR 502.3): the record on the seat and its end. */
import type { SeatId } from '../ids';
import { getSeat, setSeat } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/** Whether `obj` is a creature `active` controls that a hold keeps from untapping in this untap step. */
export function heldByLullaby(state: GameState, active: SeatId, obj: GameObject): boolean {
  return (
    getSeat(state, active).creaturesHeld === true &&
    controllerOf(state, obj) === active &&
    derive(state, obj).types.includes('creature')
  );
}

/** The untap step of `active` has run: the hold is over. */
export function releaseHeldCreatures(state: GameState, active: SeatId): GameState {
  if (getSeat(state, active).creaturesHeld === undefined) return state;
  const { creaturesHeld: _held, ...rest } = getSeat(state, active);
  return setSeat(state, rest);
}
