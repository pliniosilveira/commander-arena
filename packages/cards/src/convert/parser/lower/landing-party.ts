/**
 * Lowerings of the Landing Party deck (Strange new worlds cards). Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import { amountArg, type Effects } from './clauses';
import type { Lowering } from './types';

/**
 * "You may put a creature or Spacecraft card from your hand onto the battlefield. It enters with X additional +1/+1 counters on it if it's a creature and X additional charge counters on
 * it if it's a Spacecraft, where X is the number of differently named lands you control." (Chief Montgomery Scott; CR 608.2d, 110.2a, 122.6, 614.1c): the engine's `moveToZone` of an
 * optional `choose` of one card of the hand onto the battlefield (under the controller's control), with an amount of each kind of counter limited to the type or subtype it names.
 */
const PUT_FROM_HAND_WITH_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'putFromHandWithCounters',
  id: 'lower.put-from-hand-with-counters',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:moveWithCountersAmount'],
  lower(clause, ctx) {
    const limit = amountArg(clause, 'limit', ctx);
    if (!limit.ok) return limit;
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
              card: true,
              anyOf: [{ types: ['creature'] }, { subtypes: ['Spacecraft'] }],
            },
            optional: true,
          },
          to: 'battlefield',
          withCountersAmount: [
            { counter: '+1/+1', amount: limit.value, ifType: 'creature' },
            { counter: 'charge', amount: limit.value, ifSubtype: 'Spacecraft' },
          ],
        },
      ],
      rule: clause.rule,
    };
  },
};

export const LANDING_PARTY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_FROM_HAND_WITH_COUNTERS,
];
