/**
 * `effect.damage-discarded-value`: "~ deals damage to target creature equal to the discarded card's mana value" (Mercurial Chemister; CR 602.2b, 701.9a, 202.3, 608.2h): the damage is
 * the mana value of the card the cost of the activated ability discarded, read as it resolves (the engine's `manaValueOf` of `discardedCost`; `validateCard` refuses it where the cost
 * discards nothing). The neighbour of `effect.damage-count`, which reads counts of objects. Not read: another amount ("equal to its power"), the sacrificed permanent's value.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, DAMAGE_RECIPIENTS, operands, single } from './operands';

export const EFFECT_DAMAGE_DISCARDED_VALUE = defineRule<Clauses>({
  id: 'effect.damage-discarded-value',
  family: 'effect',
  leading: ['~'],
  cites: [
    'CR 602.2b (Activating Activated Abilities)',
    'CR 701.9a (Discard)',
    'CR 202.3 (Mana Value)',
  ],
  examples: [
    "~ deals damage to target creature equal to the discarded card's mana value",
    '~ deals damage to any target equal to the discarded card’s mana value',
  ],
  rejects: [
    '~ deals damage to target creature equal to its power',
    '~ deals damage to target creature equal to the discarded card',
    '~ deals 2 damage to target creature equal to the discarded card’s mana value',
    "it deals damage to target creature equal to the discarded card's mana value",
  ],
  parse: single(
    'effect.damage-discarded-value',
    satisfy(
      sequence(
        literal('~ deals damage to '),
        operands(DAMAGE_RECIPIENTS, 'effect.damage-discarded-value'),
        // Only the discarded card's value is read here: refusing every other amount before it is parsed keeps the closest-rule report of the other damage texts where it was.
        pattern(/ (?=equal to the discarded card['’]s mana value)/iu),
        family<IrArg>('amount', { only: ['amount.equal-to'] }),
      ),
      ([, , , amount]) => amount.kind === 'manaValueOf' && amount.of.det === 'discardedCost',
    ),
    ([, to, , amount]) => ({ verb: 'dealDamage', args: { amount, to } }),
  ),
});

export const DAMAGE_DISCARDED_VALUE_EFFECT_RULES = [EFFECT_DAMAGE_DISCARDED_VALUE];
