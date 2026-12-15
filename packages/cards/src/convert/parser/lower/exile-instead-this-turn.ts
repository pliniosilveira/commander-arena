/**
 * Clause lowering of "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under its owner's control at
 * the beginning of the next end step." (Cosmic Intervention, CR 614.1a, 614.6, 603.7, 603.7c): the engine's `exileInsteadOfGraveyardThisTurn` with `returnAtNextEndStep`.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

export const EXILE_INSTEAD_THIS_TURN_RETURN: Lowering<IrClause, Effects> = {
  head: 'exileInsteadThisTurnReturn',
  id: 'lower.exile-instead-this-turn-return',
  needs: ['effect:exileInsteadOfGraveyardThisTurn'],
  lower(clause) {
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.filter.controller !== 'you') return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    const { zone: _zone, ...what } = filter.value;
    void _zone;
    return {
      ok: true,
      value: [
        { kind: 'exileInsteadOfGraveyardThisTurn', what, returnAtNextEndStep: true as const },
      ],
      rule: clause.rule,
    };
  },
};
