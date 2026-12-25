/**
 * Lowering of "exile an artifact or creature card from your hand or graveyard and put a cage counter on it" (Mairsil, the Pretender; CR 608.2d, 122.1).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const EXILE_CARD_WITH_COUNTER: Lowering<IrClause, Effects> = {
  head: 'exileCardWithCounter',
  id: 'lower.exile-card-from-hand-or-graveyard-with-counter',
  needs: [
    'effect:moveToZone',
    'selector:choose',
    'ability:chooseAlsoGraveyard',
    'effect:addCounters',
  ],
  lower(clause) {
    const counter = arg(clause, 'counter');
    if (counter?.kind !== 'name') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: {
              zone: 'hand',
              controller: 'you',
              anyOf: [{ types: ['artifact'] }, { types: ['creature'] }],
            },
            alsoGraveyard: true,
          },
          to: 'exile',
        },
        { kind: 'addCounters', objects: { kind: 'moved' }, counter: counter.name, count: 1 },
      ],
      rule: clause.rule,
    };
  },
};

export const EXILE_CARD_WITH_COUNTER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_CARD_WITH_COUNTER,
];
