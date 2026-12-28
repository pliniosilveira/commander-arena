/**
 * "You may activate equip abilities any time you could cast an instant." (`instantSpeedEquip`; CR 702.6a, 602.5d, 307.5): the controller of a permanent or emblem with it may
 * activate equip abilities (`ActivatedAbility.equip`) whenever they have priority. Only the timing changes; targets and costs stay as they are.
 */
import type { Ability } from '../ast/types';
import type { SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { printedAbilities } from './derive-statics';
import { emblemsOf } from './emblem';
import { anyGrantsStatic, mayHaveStatic } from './printed-statics';
import { staticConditionHolds } from './static-conditions';

/** Whether one of the abilities gives the permission now (Forge Anew: only during its controller's turn). */
const has = (state: GameState, holder: GameObject, abilities: readonly Ability[]): boolean =>
  abilities.some(
    (a) =>
      a.kind === 'static' &&
      a.static.kind === 'instantSpeedEquip' &&
      (a.condition === undefined || staticConditionHolds(state, a.condition, holder)),
  );

/**
 * "You may pay {0} rather than pay the equip cost of the first equip ability you activate during each of your turns." (`firstEquipCostReplacement`; CR 702.6a, 118.9): the
 * cost `seat` may pay in place of the equip cost of the equip ability they are activating now; null after their first equip ability of the turn, outside their turn unless a
 * permanent says "each turn", or without such a permanent.
 */
export function firstEquipReplacement(state: GameState, seat: SeatId): readonly string[] | null {
  if (state.turnLog.activated.some((a) => a.equip === seat)) return null;
  for (const id of state.battlefield) {
    const holder = state.objects[id];
    if (holder === undefined || controllerOf(state, holder) !== seat) continue;
    if (!mayHaveStatic(state, holder, 'firstEquipCostReplacement')) continue;
    for (const a of derive(state, holder).abilities) {
      if (
        a.kind === 'static' &&
        a.static.kind === 'firstEquipCostReplacement' &&
        // Forge Anew: "during each of your turns"; Bruenor Battlehammer: "each turn".
        (a.static.everyTurn === true || state.turn.activeSeat === seat)
      ) {
        return a.static.cost;
      }
    }
  }
  return null;
}

/** Whether `seat` controls a permanent (its abilities after the layers, CR 613.1f) or an emblem (CR 114.4) that gives the permission. */
export function instantSpeedEquipPermitted(state: GameState, seat: SeatId): boolean {
  const granted = anyGrantsStatic(state, 'instantSpeedEquip');
  const fromPermanent = state.battlefield.some((id) => {
    const holder = state.objects[id];
    return (
      holder !== undefined &&
      (granted || mayHaveStatic(state, holder, 'instantSpeedEquip')) &&
      controllerOf(state, holder) === seat &&
      has(state, holder, derive(state, holder).abilities)
    );
  });
  return (
    fromPermanent ||
    emblemsOf(state).some((id) => {
      const emblem = state.objects[id];
      return (
        emblem !== undefined &&
        controllerOf(state, emblem) === seat &&
        has(state, emblem, printedAbilities(state, emblem))
      );
    })
  );
}
