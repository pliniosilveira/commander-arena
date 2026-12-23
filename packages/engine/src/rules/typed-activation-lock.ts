/**
 * "Activated abilities of artifacts can't be activated." (Null Rod, Stony Silence; "... of creatures your opponents control ..." Linvala, Keeper of Silence; the static
 * `cantActivateTypedAbilities`, CR 602.5, 605.1a, 101.2, 109.2): while a permanent has the ability, no player activates an activated ability, a mana ability (CR 605.1a) and a loyalty
 * ability included, of a permanent on the battlefield that is, as the layers leave it, one of the listed card types. With `opponentsOnly` only the permanents an opponent of the lock's
 * controller controls are stopped. "Can't" beats "can" (CR 101.2). CR 109.2: a description of a card type with no zone or the word "card" means a permanent on the battlefield, so an
 * artifact card in a hand with cycling is not stopped. A permanent that lost its abilities locks nothing.
 */
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';
import { staticConditionHolds } from './static-conditions';

/** Whether no activated ability of `obj` can be activated because of such a permanent (CR 602.5). */
export function activationLockedByType(state: GameState, obj: GameObject): boolean {
  if (obj.zone !== 'battlefield') return false;
  let types: readonly string[] | null = null;
  let controller: number | null = null;
  for (const id of state.battlefield) {
    const holder = state.objects[id];
    if (holder === undefined || !mayHaveStatic(state, holder, 'cantActivateTypedAbilities')) {
      continue;
    }
    for (const a of derive(state, holder).abilities) {
      if (
        a.kind !== 'static' ||
        a.static.kind !== 'cantActivateTypedAbilities' ||
        (a.condition !== undefined && !staticConditionHolds(state, a.condition, holder))
      ) {
        continue;
      }
      if (a.static.opponentsOnly === true) {
        controller ??= controllerOf(state, obj);
        if (controller === controllerOf(state, holder)) continue;
      }
      types ??= derive(state, obj).types;
      if (a.static.types.some((t) => types?.includes(t) === true)) return true;
    }
  }
  return false;
}
