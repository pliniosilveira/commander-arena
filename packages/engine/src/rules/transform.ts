/**
 * Transform (CR 701.27): a double-faced permanent is turned over so its other face is up. It is
 * the same object afterwards (CR 712.18): `GameObject.face` is all that changes, so counters,
 * attachments, damage, tapped status, continuous effects and the controller stay as they were, and
 * `derive` reads the new face's characteristics and abilities (layer 1, `rules/copiable.ts`).
 * A permanent that leaves the battlefield is a new object with its front face up (CR 712.8a, 400.7).
 */
import type { Effect } from '../ast/types';
import type { GameEvent } from '../state/events';
import { allocateTimestamp, definitionOf, patchObject } from '../state/ops';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { restampPatch } from './control';
import { hasDayNightKeyword } from './day-night';
import { transformedFace, turnedOverPatch } from './layouts';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';
import { transformCopyInstructions, transformEmblems } from './transform-copy';

/** Runs a `transform` effect for the permanents its selector names right now. */
export function runTransform(
  state: GameState,
  res: ResolutionContext,
  node: Extract<Effect, { kind: 'transform' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  let next = state;
  const events: GameEvent[] = [];
  // CR 701.27, 712.18 (Ludevic, Necrogenius): "As this creature transforms into ..., it becomes a copy of a creature card exiled with it" runs as the face turns up.
  const copies: Instruction[] = [];
  // CR 608.2c: "you may transform ~. If you do, ..." reads whether a permanent was turned over (`performed`).
  let transformed = 0;
  // CR 701.27f: this is an ability that was put on the stack at the time its object was created.
  const ability = state.objects[res.object];
  const abilityStamp = ability?.stack?.kind === 'ability' ? ability.timestamp : null;
  for (const id of resolveObjects(state, node.objects, ctx, targets)) {
    const obj = next.objects[id];
    // A token is not a double-faced card (CR 712.9) unless it is a double-faced token (CR 701.27a, 111.10i: the Incubator); a card on any other zone is not a permanent.
    if (obj?.zone !== 'battlefield') continue;
    if (obj.card === null && obj.token?.back === undefined) continue;
    // CR 702.145b, 702.145e: a permanent with daybound or nightbound can't transform except due to that ability (`rules/day-night.ts`).
    if (hasDayNightKeyword(next, obj)) continue;
    const face =
      obj.card === null
        ? obj.face === 0
          ? 1
          : 0
        : transformedFace(definitionOf(next, obj.card), obj.face);
    if (face === null) continue; // CR 712.9, 712.10: nothing happens
    // CR 701.27f: an ability of the permanent that tries to transform it does so only if it has not
    // transformed since the ability was put on the stack.
    if (
      abilityStamp !== null &&
      res.source === id &&
      obj.transformedAt !== undefined &&
      obj.transformedAt > abilityStamp
    ) {
      continue;
    }
    // CR 613.7g: a permanent that transforms gets a new timestamp; its controller has controlled it as long as before (CR 302.6).
    const [stamp, stamped] = allocateTimestamp(next);
    next = patchObject(stamped, id, {
      face,
      transformedAt: stamp,
      ...restampPatch(obj, stamp),
      ...(obj.card === null ? {} : turnedOverPatch(definitionOf(next, obj.card), obj, face)),
    });
    // CR 701.27e: "When this permanent transforms into ..." looks at this event.
    events.push({ kind: 'transformed', object: id });
    transformed += 1;
    copies.push(...transformCopyInstructions(next, id, face));
    const emblems = transformEmblems(next, id, face);
    next = emblems.state;
    events.push(...emblems.events);
  }
  return { ...done(next, events, copies), performed: transformed };
}
