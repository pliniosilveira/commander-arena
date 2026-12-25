/**
 * Who may look at a card Hideaway exiled face down (CR 702.75a, 406.3). Hideaway lets the player who controls the permanent that exiled the card look at it; and a player who
 * looked at a card before exiling it face down, or who was once allowed to look at it, may go on looking at it until it leaves exile, even after that permission no longer
 * applies. So the players who have been allowed are kept on the exiled card (`GameObject.lookers`): the player who looked as it was exiled and the controller of the
 * permanent then, and each player who takes control of the permanent later (`allowHideawayLook`, run where a permanent's controller changes). A card that leaves exile is a new
 * object with no such list (CR 400.7).
 */
import type { ObjectId, SeatId } from '../ids';
import { patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/**
 * The fields of a card the permanent `source` exiles face down with Hideaway, as it is exiled: the permanent, and the players who may look at it: `lookedBy`, who looked at it,
 * and the player who controls `source` now.
 */
export function hideawayFields(
  state: GameState,
  source: ObjectId,
  lookedBy: SeatId | undefined,
): { readonly hideaway: ObjectId; readonly lookers?: readonly SeatId[] } {
  const lookers: SeatId[] = lookedBy === undefined ? [] : [lookedBy];
  const permanent = state.objects[source];
  if (permanent?.zone === 'battlefield') {
    const seat = controllerOf(state, permanent);
    if (!lookers.includes(seat)) lookers.push(seat);
  }
  return lookers.length === 0 ? { hideaway: source } : { hideaway: source, lookers };
}

/** CR 702.75a, 406.3: the player who controls the permanent `source` now may look at the cards it exiled with Hideaway, and goes on being allowed afterwards. */
export function allowHideawayLook(state: GameState, source: ObjectId): GameState {
  const permanent = state.objects[source];
  if (permanent?.zone !== 'battlefield' || permanent.linkedExile === undefined) return state;
  const seat = controllerOf(state, permanent);
  let next = state;
  for (const id of permanent.linkedExile) {
    const card = next.objects[id];
    if (card?.zone !== 'exile' || card.hideaway !== source) continue;
    const lookers = card.lookers ?? [];
    if (!lookers.includes(seat)) next = patchObject(next, id, { lookers: [...lookers, seat] });
  }
  return next;
}

/** Whether the permanent `source` says its controller may look at the cards it exiles (`playFromLinkedExile.mayLook`, Kheru Mind-Eater, CR 406.3, 607.2a). */
export function mayLookAtExiled(state: GameState, source: ObjectId): boolean {
  const permanent = state.objects[source];
  return (
    permanent?.zone === 'battlefield' &&
    derive(state, permanent).abilities.some(
      (a) =>
        a.kind === 'static' && a.static.kind === 'playFromLinkedExile' && a.static.mayLook === true,
    )
  );
}
