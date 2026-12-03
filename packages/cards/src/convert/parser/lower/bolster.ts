/**
 * Lowering of the keyword action bolster (CR 701.39a): "bolster 2".
 */
import type { IrClause } from '../ir/types';
import { amountArg, type Effects } from './clauses';
import type { Lowering } from './types';

/** "Bolster N" (CR 701.39a): the engine's `bolster` with N, a number or X (an amount read as the effect resolves). */
export const BOLSTER: Lowering<IrClause, Effects> = {
  head: 'bolster',
  id: 'lower.bolster',
  needs: ['effect:bolster'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return { ok: true, value: [{ kind: 'bolster', count: count.value }], rule: clause.rule };
  },
};

export const BOLSTER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [BOLSTER];
