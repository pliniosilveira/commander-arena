/**
 * Lowering of "For each of those creatures, create a token that's a copy of that creature." (Hate Mirage; CR 707.2, 111.4, 608.2c): the engine's `createCopies` of the targets the
 * sentence before chose, with no exception. The tokens it makes are what the sentences after it (`ctx.tokensMade`, `moved`) are about.
 */
import type { IrClause } from '../ir/types';
import { type Effects, eachObject, failure } from './clauses';
import type { Lowering } from './types';

const CREATE_COPIES_OF_THOSE: Lowering<IrClause, Effects> = {
  head: 'createCopiesOfThose',
  id: 'lower.create-copies-of-those',
  needs: ['effect:createCopies', 'selector:target'],
  lower(clause, ctx) {
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'createCopies', objects }),
      'objects',
    );
    if (!lowered.ok) return lowered;
    // Only the targets of the sentence before: a target slot of several targets (the engine reads the group a slot named).
    const [only, ...more] = lowered.value;
    if (only === undefined || more.length > 0) return failure(clause);
    if (only.kind !== 'createCopies' || only.objects.kind !== 'target') return failure(clause);
    return lowered;
  },
};

export const HATE_MIRAGE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CREATE_COPIES_OF_THOSE,
];
