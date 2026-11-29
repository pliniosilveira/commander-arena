/**
 * Suspect (CR 701.60): a keyword action that makes a creature suspected, a designation of the permanent (`GameObject.suspected`, the timestamp of the moment it was suspected). It is
 * neither an ability nor part of the copiable values (CR 701.60b), it lasts until the permanent leaves the battlefield (CR 701.60a, CR 400.7: a new object is not suspected) and
 * the menace and "this creature can't block" it brings (CR 701.60c) are given by `rules/derive.ts` in layer 6 at that timestamp, so a creature that loses all abilities later stays
 * suspected without them.
 */
import type { Effect } from '../ast/types';
import type { GameEvent } from '../state/events';
import { allocateTimestamp, patchObject } from '../state/ops';
import type { ChosenTarget, GameState } from '../state/types';
import { derive } from './derive';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

/**
 * "Suspect target creature" (CR 701.60a): each creature the effect names that is on the battlefield becomes suspected, in the order the selector gives them. CR 701.60d: a permanent
 * that is suspected already can't become suspected again, so it keeps the timestamp it has and no event is made for it. A name that is not a creature on the battlefield does nothing
 * (only a creature is suspected, and the set is fixed now, CR 611.2c).
 */
export function runSuspect(
  state: GameState,
  node: Extract<Effect, { kind: 'suspect' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  let next = state;
  const events: GameEvent[] = [];
  for (const id of resolveObjects(state, node.objects, ctx, targets)) {
    const obj = next.objects[id];
    if (obj?.zone !== 'battlefield' || obj.suspected !== undefined) continue;
    if (!derive(next, obj).types.includes('creature')) continue;
    const [timestamp, stamped] = allocateTimestamp(next);
    next = patchObject(stamped, id, { suspected: timestamp });
    events.push({ kind: 'becameSuspected', object: id });
  }
  return events.length === 0 ? done(state) : { ...done(next, events), performed: events.length };
}
