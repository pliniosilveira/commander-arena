/** Lowering of "you may cast the discarded card without paying its mana cost" (Malcolm; CR 608.2g, 118.9): the engine's `castCard` of `moved`, free. */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

const CAST_DISCARDED: Lowering<IrClause, Effects> = {
  head: 'castDiscarded',
  id: 'lower.cast-discarded',
  needs: ['effect:castCard', 'effect:discard', 'selector:moved'],
  // The engine's `castCard` asks whether to cast it, which is the "you may".
  acceptsOptional: true,
  lower(clause, ctx) {
    if (arg(clause, 'remembered') === undefined || !clause.optional || ctx.owner !== 'ability') {
      return failure(clause);
    }
    const blocked = missingFeatures(this.needs);
    if (blocked.length > 0) return failure(clause, blocked);
    const effect: Effect = { kind: 'castCard', object: { kind: 'moved' }, free: true };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const CAST_DISCARDED_LOWERINGS = [CAST_DISCARDED];
