/**
 * The target slot of a mutating creature spell (CR 702.140a, `rules/mutate.ts`), apart from the merge itself so that the target slots of a spell (`rules/target-specs.ts`) need none of
 * the rules of zones.
 */
import type { TargetSpec } from '../ast/types';
import type { ObjectId } from '../ids';
import type { ChosenTarget, GameObject } from '../state/types';

/** The id of the target slot a mutating creature spell has (CR 702.140a). */
export const MUTATE_TARGET_ID = 'mutate';

/**
 * CR 702.140a: "it becomes a mutating creature spell and targets a non-Human creature with the same owner as this spell". The owner is read from the spell itself (`ownerOf` `this`) by the
 * target search, which supports the filter's `owner` for a slot the engine makes.
 */
export const MUTATE_TARGET_SPEC: TargetSpec = {
  id: MUTATE_TARGET_ID,
  what: {
    kind: 'object',
    filter: {
      types: ['creature'],
      notSubtypes: ['Human'],
      zone: 'battlefield',
      owner: { kind: 'ownerOf', of: { kind: 'this' } },
    },
  },
};

/** Whether the object is a mutating creature spell: a spell cast for its mutate cost (CR 702.140a), until it is put onto the battlefield or merges. */
export function isMutatingSpell(obj: GameObject): boolean {
  return obj.zone === 'stack' && obj.stack?.alt === 'mutate' && obj.stack.ability == null;
}

/** The creature a mutating creature spell targets, from the targets chosen for it that are still legal, or null. */
export function mutateTargetOf(targets: readonly ChosenTarget[]): ObjectId | null {
  for (const t of targets) {
    if (t.kind === 'object' && t.specId === MUTATE_TARGET_ID) return t.id;
  }
  return null;
}
