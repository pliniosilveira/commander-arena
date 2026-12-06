/**
 * "Players can't activate planeswalkers' loyalty abilities." (the static `cantActivateLoyaltyAbilities`, CR 606.1, 101.2): while any permanent on the battlefield has it, no player
 * activates a loyalty ability of a planeswalker. CR 101.2: "can't" beats "can", so no effect that lets a player activate more loyalty abilities (`loyaltyActivationLimit`) overrides it.
 */
import type { GameObject, GameState } from '../state/types';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';

/** Whether a permanent on the battlefield, after the layers, has the static ability (a permanent that lost its abilities has none). */
function lockInPlay(state: GameState): boolean {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || !mayHaveStatic(state, obj, 'cantActivateLoyaltyAbilities')) continue;
    if (
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'cantActivateLoyaltyAbilities',
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Whether a loyalty ability of `obj` cannot be activated by any player: the lock is in play and `obj` is a planeswalker as the layers leave it (CR 606.1: a planeswalker that is
 * a creature only for the turn is not one, and a permanent that is not a planeswalker is not stopped, whatever its abilities cost).
 */
export function loyaltyAbilitiesLocked(state: GameState, obj: GameObject): boolean {
  if (obj.zone !== 'battlefield') return false;
  return derive(state, obj).types.includes('planeswalker') && lockInPlay(state);
}
