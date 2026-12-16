/** How many times a permanent has mutated (CR 702.140c, 702.140d, 730.2). Kept apart from `mutate.ts`, which imports the zone code that `amounts.ts` is imported by. */
import type { GameObject } from '../state/types';

/**
 * "The number of times this creature has mutated" (CR 702.140c, 702.140d, 730.2): a permanent is mutated into once for each mutating creature spell that merged with it, and every merge adds
 * one component (`mergeOnto`), so the count is the components beyond the first. 0 for an object that is not a merged permanent.
 */
export function timesMutatedOf(obj: GameObject | null): number {
  return obj?.merged === undefined ? 0 : Math.max(0, obj.merged.length - 1);
}
