/**
 * "If an opponent would lose life during your turn, they lose twice that much life instead." (Bloodletter of Aclazotz; CR 614.1a, 614.5, 119.3, 120.3a): the replacement effects
 * `lifeLossDouble` of the permanents on the battlefield, read as a loss of life begins. A loss of life is damage to a player (CR 120.3a: the damage causes the loss, so the loss is
 * what is doubled, never the damage), the effect `loseLife` and a life total set to a lower number (CR 119.5); `loseLifeOf` (effect-support.ts) and the damage of `damage.ts` ask here.
 * Life a player pays as a cost (CR 119.4) is not asked (`docs/ROADMAP.md`). Each such effect applies once to one event (CR 614.5) and they only multiply, so the order they are
 * applied in (CR 616.1) never changes the result and nothing is asked.
 */
import type { SeatId } from '../ids';
import { opponentsOf } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/** The life `seat` loses when `amount` would be lost: `amount` doubled for each `lifeLossDouble` of a permanent whose controller has the turn and whose opponent `seat` is. */
export function lifeLossAfterReplacements(state: GameState, seat: SeatId, amount: number): number {
  let lost = amount;
  const active = state.turn.activeSeat;
  for (const id of state.battlefield) {
    const permanent = state.objects[id];
    if (permanent === undefined) continue;
    const controller = controllerOf(state, permanent);
    // "during your turn": the turn of the controller of the permanent; "an opponent": the player who loses life is one of their opponents.
    if (controller !== active || !opponentsOf(state, controller).includes(seat)) continue;
    for (const ability of derive(state, permanent).abilities) {
      if (ability.kind === 'replacement' && ability.replacement.kind === 'lifeLossDouble') {
        lost *= 2;
      }
    }
  }
  return lost;
}
