/**
 * Boast (CR 702.142): "Boast — [Cost]: [Effect]" means "[Cost]: [Effect]. Activate only if this creature attacked this turn and only once each turn." The parser writes both restrictions
 * on the ability (`activateOnlyIf` and `oncePerTurn`) and marks it `boast`. A `boastActivationLimit` static ability (Birgi, God of Storytelling: "Creatures you control can boast twice
 * during each of your turns rather than once.") raises the "once" for the creatures it describes; this file says by how much.
 */
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { boastLimitSources } from './derive-statics';
import { matchesFilter } from './select';

/**
 * CR 702.142a, 602.5b: how many times this turn each Boast ability of `obj` may be activated: once, or the greatest `timesEachTurn` of the `boastActivationLimit` static abilities of
 * permanents the creature's controller controls that describe it (with `yourTurnsOnly`, only during that player's turn). Several are not added up.
 */
export function boastActivationLimitOf(state: GameState, obj: GameObject): number {
  const controller = controllerOf(state, obj);
  let limit = 1;
  for (const source of boastLimitSources(state)) {
    if (source.timesEachTurn <= limit || controllerOf(state, source.object) !== controller)
      continue;
    if (source.yourTurnsOnly && state.turn.activeSeat !== controller) continue;
    if (matchesFilter(state, obj, source.creatures, { controller, source: source.object.id })) {
      limit = source.timesEachTurn;
    }
  }
  return limit;
}
