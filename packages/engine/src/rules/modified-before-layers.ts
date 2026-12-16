/**
 * CR 700.9: whether a permanent is modified, read before the layers are settled, for the subject of a static ability and for its "as long as" condition. It imports no `derive`.
 */
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { copiableValues } from './copiable';

/**
 * CR 700.9 (issue 345, Invigorating Hot Spring: "Modified creatures you control have haste."; Orochi Merge-Keeper: "As long as this creature is modified, ..."): whether `target` is modified. `derive` matches
 * that subject before the layers are settled, so what `isModified` reads through `derive` is read from the copiable values instead (CR 707.2): an Equipment or an Aura by its
 * printed or copied subtypes. A layer 4 effect that makes an attached permanent an Equipment or an Aura is not seen here (a known limit).
 */
export function modifiedBeforeLayers(state: GameState, target: GameObject): boolean {
  if (target.zone !== 'battlefield') return false;
  if (Object.values(target.counters).some((n) => n > 0)) return true;
  const owner = controllerOf(state, target);
  return state.battlefield.some((id) => {
    const attached = state.objects[id];
    if (attached === undefined || attached.attachedTo !== target.id) return false;
    const subtypes = copiableValues(state, attached).characteristics.subtypes;
    if (subtypes.includes('Equipment')) return true;
    return subtypes.includes('Aura') && controllerOf(state, attached) === owner;
  });
}
