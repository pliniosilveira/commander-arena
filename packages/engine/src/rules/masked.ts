/**
 * "If the creature that spell becomes as it resolves has not been turned face up and would assign or deal damage, be dealt damage, or become tapped, instead it's turned face up
 * and assigns or deals damage, is dealt damage, or becomes tapped" (Illusionary Mask; CR 614.1, 708.8). A permanent face down by `mask` is one that has not been turned face up:
 * turning it face up, in any way, ends this. It is a replacement effect (no stack, nobody responds), and it works without the permanent that cast the creature. Every place that
 * deals damage or taps a permanent asks here first (`test/masked-taps.test.ts` holds the tapping places to it).
 *
 * The permanent is the same object afterwards (CR 708.8), so no enters ability triggers; "when turned face up" abilities do.
 */
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { allocateTimestamp, setObject } from '../state/ops';
import type { GameState } from '../state/types';
import { controllerOf, restampPatch } from './control';
import { faceDownBy, withoutFaceDown } from './face-down';
import { markTurnedUp, putTurnedUpCounters } from './turn-up-counters';

export function turnUpMasked(
  state: GameState,
  ids: readonly ObjectId[],
): { state: GameState; events: GameEvent[] } {
  let next = state;
  const events: GameEvent[] = [];
  for (const id of ids) {
    const obj = next.objects[id];
    if (obj === undefined || obj.zone !== 'battlefield' || obj.card === null) continue;
    if (faceDownBy(obj) !== 'mask') continue;
    const seat = controllerOf(next, obj);
    const [stamp, stamped] = allocateTimestamp(next);
    next = setObject(stamped, { ...withoutFaceDown(obj), ...restampPatch(obj, stamp) });
    next = markTurnedUp(next, id);
    events.push({ kind: 'turnedFaceUp', seat, object: id, card: obj.card, cost: [] });
    const counters = putTurnedUpCounters(next, id, seat);
    next = counters.state;
    events.push(...counters.events);
  }
  return { state: next, events };
}

/**
 * The state after the creatures of `ids` that would become tapped and were cast face down by Illusionary Mask are turned face up, the events of turning them up added to
 * `events`. Called just before the permanent is tapped.
 */
export function unmaskBeforeTap(
  state: GameState,
  ids: readonly ObjectId[],
  events: GameEvent[],
): GameState {
  const unmasked = turnUpMasked(state, ids);
  events.push(...unmasked.events);
  return unmasked.state;
}
