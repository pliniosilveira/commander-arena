/**
 * Lowerings of Stumpsquall Hydra: "Distribute X +1/+1 counters among it and any number of commanders" (CR 122.6, 608.2d).
 */
import type { IrClause } from '../ir/types';
import { lowerAmount } from './amounts';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "Distribute X +1/+1 counters among it and any number of commanders" (CR 122.6, 608.2d, 903.3): the engine's `distributeCountersAmong` over the source of the ability ("it", a
 * permanent) and every commander on the battlefield, of any player, divided by the controller as the ability resolves. A spell's own text is refused: "it" is a permanent. The
 * X of an enters trigger of the permanent itself is the X of the spell it came from (CR 107.3m, `lowerAmount`).
 */
export const DISTRIBUTE_COUNTERS_AMONG_COMMANDERS: Lowering<IrClause, Effects> = {
  head: 'distributeCountersAmongCommanders',
  id: 'lower.distribute-counters-among-commanders',
  needs: ['effect:distributeCountersAmong', 'selector:each'],
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    const count = arg(clause, 'count');
    if (counter?.kind !== 'counterSpec') return failure(clause);
    if (count === undefined || (count.kind !== 'number' && count.kind !== 'x')) {
      return failure(clause);
    }
    if (ctx.owner !== 'ability') return failure(clause);
    const amount = lowerAmount(count, ctx, clause.rule);
    if (!amount.ok) return amount;
    return {
      ok: true,
      value: [
        {
          kind: 'distributeCountersAmong',
          count: amount.value,
          counter: counter.name,
          among: {
            kind: 'each',
            filter: { zone: 'battlefield', commander: true },
            plus: { kind: 'this' },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const DISTRIBUTE_AMONG_COMMANDERS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DISTRIBUTE_COUNTERS_AMONG_COMMANDERS,
];
