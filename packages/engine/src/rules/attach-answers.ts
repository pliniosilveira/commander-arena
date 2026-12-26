/**
 * Where the answers of the "As this Equipment becomes attached, choose ..." questions go (`rules/attach-as-choose.ts`): onto the first instruction of the queue that attaches the
 * permanent that asked, an `attachNow` or a `move` that makes it enter attached.
 */
import type { ObjectId } from '../ids';
import type { ChosenValues, Instruction } from '../state/types';

export function withAttachAnswer(
  queue: readonly Instruction[],
  forAttach: ObjectId,
  answer: ChosenValues,
): Instruction[] {
  let found = false;
  return queue.map((i) => {
    const attaches =
      (i.kind === 'attachNow' && i.object === forAttach) ||
      (i.kind === 'move' && i.object === forAttach && i.attachTo !== undefined);
    if (found || !attaches) return i;
    found = true;
    return { ...i, asAttached: { ...i.asAttached, ...answer } };
  });
}
