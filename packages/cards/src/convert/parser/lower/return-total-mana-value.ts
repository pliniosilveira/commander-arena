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

/**
 * "Return up to two creature cards with total mana value 4 or less from your graveyard to the battlefield." (Lively Dirge, CR 608.2d, 202.3, 110.2a): the same move with a `count`
 * instead of `anyNumber`.
 */
const RETURN_UP_TO_TOTAL_MANA_VALUE: Lowering<IrClause, Effects> = {
  head: 'returnUpToTotalManaValue',
  id: 'lower.return-up-to-total-mana-value',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseTotalManaValueAtMost'],
  lower(clause) {
    const types = arg(clause, 'types');
    const total = arg(clause, 'total');
    const cards = arg(clause, 'cards');
    if (
      types?.kind !== 'typeList' ||
      types.cardTypes === undefined ||
      total?.kind !== 'number' ||
      cards?.kind !== 'number'
    ) {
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
            count: cards.value,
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

/**
 * "Return any number of other creature cards with total power X or less from your graveyard to the battlefield, where X is this creature's power." (Moorland Rescuer, CR 608.2d, 208.1,
 * 608.2h): the same move with `totalPowerAtMost` of the power of the permanent with the ability (last-known information once it died) and `other` (not the card it became).
 */
const RETURN_ANY_NUMBER_OTHER_TOTAL_POWER: Lowering<IrClause, Effects> = {
  head: 'returnAnyNumberOtherTotalPower',
  id: 'lower.return-any-number-other-total-power',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseTotalPowerAtMost'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'graveyard', controller: 'you', types: ['creature'], other: true },
            anyNumber: true,
            optional: true,
            totalPowerAtMost: { kind: 'powerOf', of: { kind: 'this' } },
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
  RETURN_UP_TO_TOTAL_MANA_VALUE,
  RETURN_ANY_NUMBER_OTHER_TOTAL_POWER,
];
