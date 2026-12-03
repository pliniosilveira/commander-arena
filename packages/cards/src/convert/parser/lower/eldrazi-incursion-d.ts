/**
 * Lowering of group D of the Eldrazi Incursion deck (issue 115, Ulalek, Fused Atrocity): "copy all spells you control, then copy all other activated and triggered abilities you
 * control" (CR 707.10, 707.10c, 113.7a), the engine's `copyStackObjects`. Only in a triggered or activated ability: "other" abilities are those other than the one resolving, which a
 * spell's own text has none of.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

const COPY_ALL_ON_STACK: Lowering<IrClause, Effects> = {
  head: 'copyStackObjects',
  id: 'lower.copyStackObjects',
  needs: ['effect:copyStackObjects'],
  lower(clause, ctx) {
    if (ctx.owner === 'spell') return failure(clause);
    const missing = missingFeatures(['effect:copyStackObjects']);
    if (missing.length > 0) return failure(clause, missing);
    const newTargets = arg(clause, 'newTargets');
    const abilities = arg(clause, 'abilities');
    if (newTargets?.kind !== 'flag') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'copyStackObjects',
          what: abilities?.kind === 'flag' && abilities.value ? 'abilities' : 'spells',
          newTargets: newTargets.value ? 'may' : 'no',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const ELDRAZI_INCURSION_D_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  COPY_ALL_ON_STACK,
];
