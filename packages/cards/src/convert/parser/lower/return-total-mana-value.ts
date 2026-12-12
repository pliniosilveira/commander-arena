/**
 * Lowering of Technomancer (issue 162): "Return any number of artifact creature cards with total mana value 6 or less from your graveyard to the battlefield." The engine's
 * `moveToZone` onto the battlefield of a `choose` selector over the controller's graveyard with `anyNumber`, `optional` and `totalManaValueAtMost` (CR 608.2d, 202.3); the cards
 * chosen enter together under the controller's control (CR 110.2a).
 */
import type { CardType } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const RETURN_ANY_NUMBER_TOTAL_MANA_VALUE: Lowering<IrClause, Effects> = {
  head: 'returnAnyNumberTotalManaValue',
  id: 'lower.return-any-number-total-mana-value',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseTotalManaValueAtMost'],
  lower(clause) {
    const types = arg(clause, 'types');
    const total = arg(clause, 'total');
    if (types?.kind !== 'typeList' || types.cardTypes === undefined || total?.kind !== 'number') {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: {
              zone: 'graveyard',
              controller: 'you',
              types: types.cardTypes as readonly CardType[] as CardType[],
            },
            anyNumber: true,
            optional: true,
            totalManaValueAtMost: total.value,
          },
          to: 'battlefield',
          controller: 'you',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const RETURN_TOTAL_MANA_VALUE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  RETURN_ANY_NUMBER_TOTAL_MANA_VALUE,
];
