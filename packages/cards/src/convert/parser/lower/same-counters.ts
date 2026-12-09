/**
 * Lowering of "they put the same number and kind of counters on ~" (Bold Plagiarist, CR 122.6): the engine's `addCounters` with `counterOfTrigger`.
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

export const PUT_SAME_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'putSameCounters',
  id: 'lower.put-same-counters',
  needs: ['effect:addCounters', 'trigger:countersAddedByOpponent'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'addCounters',
        objects: { kind: 'this' },
        counter: '',
        count: { kind: 'triggerDamage' },
        counterOfTrigger: true,
      },
    ],
    rule: clause.rule,
  }),
};

/** "Put the same number and kind of counters on ~" (Captain Marvel, Apex Avenger, CR 122.6): the same `addCounters`, for the controller of the ability; "you may" is the clause's own. */
export const PUT_SAME_COUNTERS_YOU: Lowering<IrClause, Effects> = {
  head: 'putSameCountersYou',
  id: 'lower.put-same-counters-you',
  needs: ['effect:addCounters'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'addCounters',
        objects: { kind: 'this' },
        counter: '',
        count: { kind: 'triggerDamage' },
        counterOfTrigger: true,
      },
    ],
    rule: clause.rule,
  }),
};

export const SAME_COUNTERS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_SAME_COUNTERS,
  PUT_SAME_COUNTERS_YOU,
];
