/**
 * "Triggered abilities you control can't cause you to sacrifice or exile creature tokens you control." (The Master, Multiplied; CR 101.2, 603.3, 701.21a): the static ability
 * `creatureTokensSafeFromOwnTriggers`. While a triggered ability its controller has on the stack resolves, the creature tokens that player controls are not sacrificed (nor offered for
 * a sacrifice, which includes a cost paid as part of the resolution) and not exiled by an instruction of the ability. State-based actions and other players' effects are not affected.
 */
import type { ObjectId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { anyGrantsStatic, mayHaveStatic } from './printed-statics';

/** Whether the triggered ability that is resolving now may not sacrifice or exile the permanent `id`. */
export function sparedFromOwnTrigger(state: GameState, id: ObjectId): boolean {
  const res = state.resolution;
  if (res === null) return false;
  const stack = state.objects[res.object]?.stack;
  if (stack?.kind !== 'ability' || stack.ability?.kind !== 'triggered') return false;
  const obj = state.objects[id];
  if (obj?.zone !== 'battlefield' || obj.token === null) return false;
  if (
    controllerOf(state, obj) !== res.controller ||
    !derive(state, obj).types.includes('creature')
  ) {
    return false;
  }
  return state.battlefield.some((other) => {
    const p = state.objects[other];
    if (p === undefined || controllerOf(state, p) !== res.controller) return false;
    if (
      !mayHaveStatic(state, p, 'creatureTokensSafeFromOwnTriggers') &&
      !anyGrantsStatic(state, 'creatureTokensSafeFromOwnTriggers')
    ) {
      return false;
    }
    return derive(state, p).abilities.some(
      (a) => a.kind === 'static' && a.static.kind === 'creatureTokensSafeFromOwnTriggers',
    );
  });
}
