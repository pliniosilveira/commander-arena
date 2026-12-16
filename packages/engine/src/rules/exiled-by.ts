/**
 * "You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those
 * spells." (Haldan, Avid Arcanist; CR 601.2a, 305.1, 609.4b, 604.1, 122.1): the static ability `playFromExiledByYou` of a permanent lets its controller play, as though from their hand, each card
 * in exile that they exiled (`GameObject.exiledBy`) with a counter of the named kind on it, whoever owns it. A land is played as a land play and a spell is cast at the timing of its type paying
 * its ordinary cost, both checked where the card is played (`rules/legality.ts`); a spell must not be a creature spell, so the face cast is read (a creature card with an Adventure is cast as
 * the Adventure, a noncreature spell). The permission is the permanent's: it is gone when the permanent leaves the battlefield or loses its abilities, and it counts the cards exiled before the
 * permanent entered. It is not used up.
 *
 * `exiledBy` is set where an effect exiles a card: the controller of that effect, never the card's owner by assumption (CR 406.1, 608.2).
 */
import type { ObjectId, SeatId } from '../ids';
import { patchObject } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { type ExiledCounterPlaySource, exiledCounterPlaySources } from './derive-statics';
import { asFace } from './layouts';

/** `state` with each of `ids` that is in exile marked as exiled by `seat`, the controller of the effect that exiled it. */
export function markExiledBy(state: GameState, ids: readonly ObjectId[], seat: SeatId): GameState {
  let next = state;
  for (const id of ids) {
    if (next.objects[id]?.zone === 'exile') next = patchObject(next, id, { exiledBy: seat });
  }
  return next;
}

/**
 * The permission of a permanent `seat` controls that lets them play `obj`, a card in exile they exiled with a counter of its kind on it, or null. Without `face` the card as a whole is
 * asked (a land to play, or a card some face of which may be cast); with `face`, that face as a spell: a creature face is not permitted. One that lets the mana be spent as though of any
 * color is preferred, as the player may choose which permission they use.
 */
function exiledCounterSource(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  asLand: boolean,
  face: number | undefined,
): ExiledCounterPlaySource | null {
  if (obj.zone !== 'exile' || obj.exiledBy !== seat) return null;
  // CR 304.1: the face cast is read (an Adventure is an instant or sorcery face); "play lands" is no restriction to a land.
  if (
    !asLand &&
    face !== undefined &&
    derive(state, asFace(obj, face)).types.includes('creature')
  ) {
    return null;
  }
  let found: ExiledCounterPlaySource | null = null;
  for (const source of exiledCounterPlaySources(state)) {
    if (controllerOf(state, source.object) !== seat) continue;
    if ((obj.counters[source.counter] ?? 0) <= 0) continue;
    if (source.anyManaColor === true) return source;
    found ??= source;
  }
  return found;
}

/** Whether a `playFromExiledByYou` permission lets `seat` play `obj` (a land play when `asLand`) or cast its face `face` (see the head of the file). */
export function exiledByYouPermitted(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  asLand = false,
  face?: number,
): boolean {
  return exiledCounterSource(state, seat, obj, asLand, face) !== null;
}

/** Whether the spell cast from exile as `obj` is cast with a `playFromExiledByYou` permission that lets its mana be spent as though it were mana of any color (CR 609.4b). */
export function exiledByYouAnyColor(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (obj.zone !== 'exile' || obj.exiledBy !== seat) return false;
  // The face is not known here: any face may be cast, and a creature face is not offered by `exiledByYouPermitted`, so the rider is read for the card.
  return exiledCounterSource(state, seat, obj, true, undefined)?.anyManaColor === true;
}
