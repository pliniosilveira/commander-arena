/**
 * Lowering of Vastwood Hydra: "distribute a number of +1/+1 counters equal to the number of +1/+1 counters on ~ among any number of creatures you control" (CR 608.2d, 608.2h, 122.6).
 */
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * "Distribute N counters among any number of creatures you control" with no target (CR 608.2d): the engine's `distributeCountersAmong`, whose count is read as the effect runs (CR 608.2h)
 * and whose division the controller chooses then. The group is a plural noun with no determiner (the engine's `each`); a determiner of target is another rule's business.
 */
export const DISTRIBUTE_COUNTERS_AMONG: Lowering<IrClause, Effects> = {
  head: 'distributeCountersAmong',
  id: 'lower.distribute-counters-among',
  needs: ['effect:distributeCountersAmong', 'selector:each'],
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    const among = arg(clause, 'among');
    if (counter?.kind !== 'counterSpec' || among?.kind !== 'noun') {
      return failure(clause);
    }
    if (among.det !== 'each') return failure(clause);
    const amount = amountArg(clause, 'count', ctx);
    if (!amount.ok) return amount;
    const objects = objectSelectorOf(among, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'each') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'distributeCountersAmong',
          counter: counter.name,
          count: amount.value,
          among: objects.value,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const DISTRIBUTE_AMONG_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DISTRIBUTE_COUNTERS_AMONG,
];
