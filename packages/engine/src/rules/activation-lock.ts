/**
 * "During your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments." (Grand Abolisher, the `activateAbilitiesOf` of the static
 * `opponentsCantCastOnYourTurn`, CR 101.2, 602.5, 604.1): while a permanent controlled by the active player has the ability (and its condition holds), no opponent of that player activates
 * an activated ability, a mana ability included (CR 605.1a), of an object that is as the layers leave it one of the listed card types. "Can't" beats "can" (CR 101.2). Casting spells is
 * stopped where the engine decides whether a card can be cast (`rules/cast-restrictions.ts`); a loyalty ability of a planeswalker, a land's ability and the special actions are not stopped.
 */
import type { SeatId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';
import { staticConditionHolds } from './static-conditions';

/** Whether `seat` cannot activate an ability of `obj` because of such a permanent of the active player. */
export function activationLockedByOpponentsPermanent(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): boolean {
  const active = state.turn.activeSeat;
  if (seat === active) return false;
  let types: readonly string[] | null = null;
  for (const id of state.battlefield) {
    const holder = state.objects[id];
    if (holder === undefined || controllerOf(state, holder) !== active) continue;
    if (!mayHaveStatic(state, holder, 'opponentsCantCastOnYourTurn')) continue;
    for (const a of derive(state, holder).abilities) {
      if (
        a.kind !== 'static' ||
        a.static.kind !== 'opponentsCantCastOnYourTurn' ||
        a.static.activateAbilitiesOf === undefined ||
        (a.condition !== undefined && !staticConditionHolds(state, a.condition, holder))
      ) {
        continue;
      }
      types ??= derive(state, obj).types;
      if (a.static.activateAbilitiesOf.some((t) => types?.includes(t) === true)) return true;
    }
  }
  return false;
}
