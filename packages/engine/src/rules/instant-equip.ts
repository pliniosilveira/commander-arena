/**
 * "You may activate equip abilities any time you could cast an instant." (`instantSpeedEquip`; CR 702.6a, 602.5d, 307.5): the controller of a permanent or emblem with it may
 * activate equip abilities (`ActivatedAbility.equip`) whenever they have priority. Only the timing changes; targets and costs stay as they are.
 */
import type { Ability } from '../ast/types';
import type { SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { printedAbilities } from './derive-statics';
import { emblemsOf } from './emblem';
import { anyGrantsStatic, mayHaveStatic } from './printed-statics';

const has = (abilities: readonly Ability[]): boolean =>
  abilities.some((a) => a.kind === 'static' && a.static.kind === 'instantSpeedEquip');

/** Whether `seat` controls a permanent (its abilities after the layers, CR 613.1f) or an emblem (CR 114.4) that gives the permission. */
export function instantSpeedEquipPermitted(state: GameState, seat: SeatId): boolean {
  const granted = anyGrantsStatic(state, 'instantSpeedEquip');
  const fromPermanent = state.battlefield.some((id) => {
    const holder = state.objects[id];
    return (
      holder !== undefined &&
      (granted || mayHaveStatic(state, holder, 'instantSpeedEquip')) &&
      controllerOf(state, holder) === seat &&
      has(derive(state, holder).abilities)
    );
  });
  return (
    fromPermanent ||
    emblemsOf(state).some((id) => {
      const emblem = state.objects[id];
      return (
        emblem !== undefined &&
        controllerOf(state, emblem) === seat &&
        has(printedAbilities(state, emblem))
      );
    })
  );
}
