/**
 * The effect "turn ~ face down" (CR 708.2a, 708.2b, 712.16; Obscuring Aether): a face-up permanent on the battlefield becomes a face-down 2/2 creature with no characteristics of its
 * own (`rules/face-down.ts`). It is the same object (CR 708.8: nothing enters or leaves, so no enters ability triggers), face down by `morph` as the card of a morph is: the card's morph
 * cost, if it has one, turns it face up; a card without one has no way back (Obscuring Aether's ruling).
 *
 * Nothing happens to a permanent that is already face down (CR 708.2b), a double-faced or melded permanent (CR 712.16) or a token (no card stands behind it to be hidden).
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { allocateTimestamp, definitionOf, setObject } from '../state/ops';
import type { ChosenTarget, GameState } from '../state/types';
import { controllerOf, restampPatch } from './control';
import { isFaceDown, withFaceDown } from './face-down';
import { isDoubleFaced } from './layouts';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

/** Turns each face-up permanent the effect names face down, one after the other. */
export function runTurnFaceDown(
  state: GameState,
  effect: Extract<Effect, { kind: 'turnFaceDown' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const turned = turnFaceDownAll(
    state,
    resolveObjects(state, effect.objects, ctx, targets),
    effect.as ?? 'morph',
  );
  return { ...done(turned.state, turned.events), performed: turned.count };
}

/**
 * Turns each of the permanents `ids` that can be turned face down face down, one after the other (CR 708.2a, 708.2b, 712.16), and says how many were: the one routine behind the effect
 * and behind "as this enters, turn all other nontoken creatures face down" (`asEntersTurnFaceDown`, `rules/enters-turn-face-down.ts`).
 */
export function turnFaceDownAll(
  state: GameState,
  ids: readonly ObjectId[],
  by: 'morph' | 'cyberman' = 'morph',
): { state: GameState; events: GameEvent[]; count: number } {
  let next = state;
  const events: GameEvent[] = [];
  let count = 0;
  for (const id of ids) {
    const obj = next.objects[id];
    if (obj === undefined || obj.zone !== 'battlefield') continue;
    // A token has no card to hide, so only an effect that gives it characteristics of its own (a Cyberman) turns it face down (docs/ROADMAP.md).
    if (obj.card === null && (by !== 'cyberman' || obj.token === null || obj.emblem === true)) {
      continue;
    }
    if (isFaceDown(obj)) continue; // CR 708.2b
    // CR 712.16: a double-faced permanent, a token with a back face included, can't be turned face down.
    if (obj.meldedWith !== undefined || obj.token?.back !== undefined) continue;
    if (obj.card !== null && isDoubleFaced(definitionOf(next, obj.card))) continue;
    if (obj.merged !== undefined) continue; // CR 730.2f, 730.2j: a merged permanent is not turned face down (docs/ROADMAP.md)
    // CR 613.7f: turned face down, it gets a new timestamp; its controller has controlled it as long as before (CR 302.6).
    const [stamp, stamped] = allocateTimestamp(next);
    next = setObject(stamped, {
      ...withFaceDown(stamped, obj, by),
      ...restampPatch(obj, stamp),
    });
    // CR 611.2a, 708.8 (Vesuvan Shapeshifter): "until ~ is turned face down": the copy effect that lasts until then ends as it is turned down, and it is face down with the values of
    // its card (CR 708.2): the copy effects are the only ones this ends, so what else was applied to it stays.
    next = {
      ...next,
      continuousEffects: next.continuousEffects.filter(
        (e) =>
          !(typeof e.until === 'object' && e.until.kind === 'whileFaceUp' && e.until.object === id),
      ),
    };
    events.push({ kind: 'turnedFaceDown', seat: controllerOf(next, obj), object: id });
    count += 1;
  }
  return { state: next, events, count };
}
