/**
 * "As ~ is turned face up, put five +1/+1 counters on it." (CR 701.40b, 708.8, 614.1c; Hooded Hydra): the `asTurnedFaceUp` replacement of the card's face-up side. A face-down
 * permanent has no abilities (CR 708.2), so it is read from the card behind the object. Whether the permanent is turned face up by the special action or by an effect, the
 * counters are put on it as it turns, before the `turnedFaceUp` event is looked at for triggers.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameObject, GameState } from '../state/types';
import { copiableValues } from './copiable';
import { counterBonuses } from './counter-bonus';
import { counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';

/** CR 701.40b, 400.7: remembers that the permanent was turned face up this turn (the turn log, for `ObjectFilter.turnedFaceUpThisTurn`). */
export function markTurnedUp(state: GameState, object: ObjectId): GameState {
  const done = state.turnLog.turnedUp ?? [];
  if (done.includes(object)) return state;
  return { ...state, turnLog: { ...state.turnLog, turnedUp: [...done, object] } };
}

/**
 * Puts the counters of each `asTurnedFaceUp` ability `object` has on it; `state` is the one after it was turned face up, so the abilities are its copiable values then (CR 708.8, 708.11): the
 * card's own, or those of what it became a copy of as it turned (Vesuvan Shapeshifter copying Hooded Hydra, CR 707.9).
 */
export function putTurnedUpCounters(
  state: GameState,
  object: ObjectId,
  seat: SeatId,
): { state: GameState; events: GameEvent[] } {
  const obj = state.objects[object];
  const events: GameEvent[] = [];
  if (obj === undefined || obj.card === null) return { state, events };
  let next = state;
  for (const ability of copiableValues(state, obj).abilities) {
    if (ability.kind !== 'replacement' || ability.replacement.kind !== 'asTurnedFaceUp') continue;
    const put = putCountersOn(
      next,
      next,
      object,
      ability.replacement.counter,
      ability.replacement.count,
      seat,
      counterBlockers(next),
      counterBonuses(next),
    );
    next = put.state;
    events.push(...put.events);
  }
  return { state: next, events };
}

/**
 * CR 702.37e, 107.3: the patch that records the X paid for the morph cost that turned `obj` face up (`GameObject.turnedUpX`). Nothing is recorded for an X of 0 on a permanent that has
 * none; a permanent that remembers an earlier X is reset to 0 (turned face up by an effect, or its cost paid with X = 0), as no X was paid this time.
 */
export function turnedUpXPatch(obj: GameObject, x: number): { readonly turnedUpX?: number } {
  return x > 0 || obj.turnedUpX !== undefined ? { turnedUpX: x } : {};
}
