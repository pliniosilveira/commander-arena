/**
 * The lowering of `rules/effect/remove-all-of-them.ts`: "..., remove all of them" after "if it has eight or more night counters on it" (Replicating Ring, CR 122.1, 122.2, 608.2c): the
 * engine's `removeAllCounters` of the kind and of the permanent the count before it named (`ctx.countedCounters`). With no such count before it, or one that is not about this
 * permanent, the words are refused rather than guessed.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const REMOVE_ALL_OF_THEM: Lowering<IrClause, Effects> = {
  head: 'removeAllOfThem',
  id: 'lower.remove-all-of-them',
  needs: ['effect:removeAllCounters'],
  lower: (clause, ctx) => {
    const counted = ctx.countedCounters;
    if (counted === null || counted.of.kind !== 'this') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'removeAllCounters', objects: counted.of, counter: counted.counter }],
      rule: clause.rule,
    };
  },
};

export const REMOVE_ALL_OF_THEM_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REMOVE_ALL_OF_THEM,
];
