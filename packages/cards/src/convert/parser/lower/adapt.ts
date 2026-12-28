/**
 * "Adapt N" (CR 701.46a, Pteramander): "If this permanent has no +1/+1 counters on it, put N +1/+1 counters on it." The engine's `adapt`, which also reads an effect that lets
 * the permanent adapt as though it had none (Biomancer's Familiar, `adaptAsThoughFresh`).
 */

import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

const ADAPT: Lowering<IrClause, Effects> = {
  head: 'adapt',
  id: 'lower.adapt',
  needs: ['effect:adapt'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return { ok: true, value: [{ kind: 'adapt', count: count.value }], rule: clause.rule };
  },
};

/** Biomancer's Familiar: the chosen creature's next adapting this turn ignores its +1/+1 counters. */
const ADAPT_AS_THOUGH_FRESH: Lowering<IrClause, Effects> = {
  head: 'adaptAsThoughFresh',
  id: 'lower.adapt-as-though-fresh',
  needs: ['effect:adaptAsThoughFresh', 'selector:target'],
  lower(clause, ctx) {
    const noun = arg(clause, 'creature');
    if (noun?.kind !== 'noun') return failure(clause);
    const creature = objectSelectorOf(noun, ctx);
    if (!creature.ok) return creature;
    return {
      ok: true,
      value: [{ kind: 'adaptAsThoughFresh', objects: creature.value }],
      rule: clause.rule,
    };
  },
};

export const ADAPT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  ADAPT,
  ADAPT_AS_THOUGH_FRESH,
];
