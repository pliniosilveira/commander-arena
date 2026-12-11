/** Lowering of "it becomes plotted" (Jace Reawakened; CR 702.170a-d): the engine's `becomePlotted` of the card the earlier instruction exiled (`moved`). */
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import type { Lowering } from './types';

export const BECOMES_PLOTTED: Lowering<IrClause, Effects> = {
  head: 'becomePlotted',
  id: 'lower.becomes-plotted',
  needs: ['effect:becomePlotted'],
  lower(clause, ctx) {
    const noun = operand(clause, 'objects');
    if (noun?.kind !== 'noun') return failure(clause);
    // CR 400.7j, 608.2c: "it" is the card the offer before it exiled (`ctx.chosenExiled`), which the engine names `moved`; "it" with another antecedent is not read.
    if (noun.det !== 'anaphor' || noun.ref !== 'moved' || !ctx.chosenExiled) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'becomePlotted', objects: { kind: 'moved' } }],
      rule: clause.rule,
    };
  },
};

export const PLOTTED_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [BECOMES_PLOTTED];
