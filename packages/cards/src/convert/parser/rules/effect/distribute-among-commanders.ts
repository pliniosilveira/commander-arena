/**
 * Effect rules of Stumpsquall Hydra: "Distribute X +1/+1 counters among it and any number of commanders" (CR 122.6, 608.2d).
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrCounterSpec } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const COUNTER_NAME = /[+-]\d+\/[+-]\d+|[a-z]+/i;

/**
 * `effect.distribute-counters-among-commanders`: "distribute X +1/+1 counters among it and any number of commanders" (CR 122.6: counters put on objects; CR 608.2d: the controller chooses the
 * division as the effect resolves, nothing is targeted; CR 903.3: a commander is a card its owner designated, of any player). The count is a number or X (CR 107.3a, 107.3m: in
 * the enters trigger of the permanent itself, the X of the spell). The engine's `distributeCountersAmong` over the source and the commanders on the battlefield. Not read:
 * "any number of target ...", a singular "commander", "commanders you control", a missing "it", amount or counter kind, a singular "counter", or anything after the sentence.
 */
export const EFFECT_DISTRIBUTE_COUNTERS_AMONG_COMMANDERS = defineRule<Clauses>({
  id: 'effect.distribute-counters-among-commanders',
  family: 'effect',
  leading: ['distribute'],
  cites: [
    'CR 122.6 (Counters)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 903.3 (Commander)',
    'CR 107.3a (Numbers and Symbols)',
  ],
  examples: [
    'distribute X +1/+1 counters among it and any number of commanders',
    'distribute three +1/+1 counters among it and any number of commanders',
    'distribute 2 +1/+1 counters among it and any number of commanders',
  ],
  rejects: [
    'distribute X +1/+1 counters among it and any number of commander',
    'distribute X +1/+1 counters among it and any number of commanders you control',
    'distribute X +1/+1 counters among it and any number of target commanders',
    'distribute X +1/+1 counters among any number of commanders',
    'distribute +1/+1 counters among it and any number of commanders',
    'distribute X +1/+1 counter among it and any number of commanders',
    'distribute X counters among it and any number of commanders',
    'distribute X +1/+1 counters among it and any number of creatures',
    'distribute X +1/+1 counters among it and any number of commanders and draw a card',
    'distribute that many +1/+1 counters among it and any number of commanders',
  ],
  parse: single(
    'effect.distribute-counters-among-commanders',
    sequence(
      literal('distribute '),
      family<IrAmount>('amount', { only: ['amount.number', 'amount.x'] }),
      literal(' '),
      map(
        spanned(pattern(COUNTER_NAME)),
        ({ value, span }): IrCounterSpec => ({
          kind: 'counterSpec',
          name: value[0].toLowerCase(),
          span,
          rule: 'effect.distribute-counters-among-commanders',
        }),
      ),
      literal(' counters among it and any number of commanders'),
    ),
    ([, count, , counter]) => ({
      verb: 'distributeCountersAmongCommanders',
      args: { count, counter },
    }),
  ),
});

export const DISTRIBUTE_AMONG_COMMANDERS_EFFECT_RULES = [
  EFFECT_DISTRIBUTE_COUNTERS_AMONG_COMMANDERS,
];
