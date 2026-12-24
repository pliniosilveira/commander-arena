/**
 * Lowering of "return to your hand the creature card in your graveyard with the greatest power" (Desecrator Hag; CR 608.2d, 208.1): the engine's `moveToZone` of a choice among
 * the controller's graveyard creature cards, limited to those of the greatest power (the controller chooses among the tied, CR 608.2d).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

export const GRAVEYARD_GREATEST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  {
    head: 'returnGreatestPowerCardToHand',
    id: 'lower.return-greatest-power-card-to-hand',
    needs: ['effect:moveToZone', 'selector:choose'],
    lower(clause) {
      const card = arg(clause, 'card');
      if (card?.kind !== 'noun') return failure(clause);
      const filter = lowerFilter(card);
      if (!filter.ok) return filter;
      return {
        ok: true,
        value: [
          {
            kind: 'moveToZone',
            objects: {
              kind: 'choose',
              filter: { ...filter.value, controller: 'you' },
              greatest: 'power',
            },
            to: 'hand',
          },
        ],
        rule: clause.rule,
      };
    },
  },
];
