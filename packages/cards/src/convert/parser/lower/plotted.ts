/** Lowering of "it becomes plotted" (Jace Reawakened; CR 702.170a-d): the engine's `becomePlotted` of the card the earlier instruction exiled (`moved`). */
import type { IrClause } from '../ir/types';
import { amountArg, type Effects, failure, operand } from './clauses';
import type { Lowering } from './types';

export const BECOMES_PLOTTED: Lowering<IrClause, Effects> = {
  head: 'becomePlotted',
  id: 'lower.becomes-plotted',
  needs: ['effect:becomePlotted'],
  lower(clause, ctx) {
    const noun = operand(clause, 'objects');
    if (noun?.kind !== 'noun') return failure(clause);
    // CR 400.7j, 608.2c: "it" is the card the offer before it exiled (`ctx.chosenExiled`), which the engine names `moved`; "it" with another antecedent is not read.
    // Aven Interrupter: "exile target spell. It becomes plotted." binds "it" to the target; the card it became in exile is what moved.
    const offered = noun.ref === 'moved' && ctx.chosenExiled;
    const spell = noun.ref !== undefined && noun.ref === ctx.exiledSpellTarget;
    if (noun.det !== 'anaphor' || !(offered || spell)) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'becomePlotted', objects: { kind: 'moved' } }],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand." (Make Your Own Luck, CR 401.2,
 * 406.3, 702.170c-d): the card the offer exiled is what `moved` names; with none exiled ("If you do" not met) `becomePlotted` finds no card in exile and does nothing.
 */
const LOOK_EXILE_NONLAND_PLOTTED: Lowering<IrClause, Effects> = {
  head: 'lookExileNonlandPlotted',
  id: 'lower.look-exile-nonland-plotted',
  needs: ['effect:lookAtTop', 'effect:becomePlotted'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: { notTypes: ['land'] }, max: 1, to: 'exile' },
          rest: 'hand',
        },
        { kind: 'becomePlotted', objects: { kind: 'moved' } },
      ],
      rule: clause.rule,
    };
  },
};

export const PLOTTED_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  BECOMES_PLOTTED,
  LOOK_EXILE_NONLAND_PLOTTED,
];
