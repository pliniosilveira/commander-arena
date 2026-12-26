/**
 * Effect rule of Avacyn's Judgment (CR 601.2d, 608.2c, 702.35a): the elliptical "it deals X damage divided as you choose among those permanents and/or players" that ends
 * "If this spell's madness cost was paid, it deals X damage divided as you choose among those permanents and/or players instead.", where the sentence before it
 * ("~ deals 2 damage divided as you choose among any number of targets.") has said who is dealt the damage. It names no targets of its own, so it means something only as the
 * "instead" of a divided damage, and the lowering of such a sentence is the only one that reads it (`lowerDividedInstead`): the total of the earlier division is the new amount
 * when the condition holds.
 */
import { choice, literal, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.damage-divided-instead';

/**
 * `effect.damage-divided-instead`: "it deals X damage divided as you choose among those permanents and/or players" (the source "it" or "~"; the amount a number, X or twice X). Not read: any
 * other targets than "those permanents and/or players", "those targets" or "them", a missing "divided as you choose", an amount that is a phrase.
 */
export const EFFECT_DAMAGE_DIVIDED_INSTEAD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['~', 'it'],
  cites: [
    'CR 601.2d (Casting Spells)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 120.3 (Damage)',
  ],
  examples: [
    'it deals X damage divided as you choose among those permanents and/or players',
    '~ deals X damage divided as you choose among those permanents and/or players',
    'it deals 4 damage divided as you choose among those targets',
    // Shatterskull Smashing: "If X is 6 or more, ~ deals twice X damage divided as you choose among them instead."
    '~ deals twice X damage divided as you choose among them',
  ],
  rejects: [
    'it deals X damage divided as you choose among those creatures',
    'it deals X damage divided as you choose among target creatures',
    'it deals X damage divided among those permanents and/or players',
    'it deals X damage as you choose among those permanents and/or players',
    'it deals damage divided as you choose among those permanents and/or players',
    'it deals X damage divided as you choose among those permanents and/or players and draw a card',
    'its deals X damage divided as you choose among those permanents and/or players',
  ],
  parse: single(
    ID,
    sequence(
      // "it" is the spell itself (CR 113.7a: the source of the damage of the sentence before it); no other object can be named here.
      choice(literal('~ deals '), literal('it deals ')),
      family<IrAmount>('amount', { only: ['amount.number', 'amount.x', 'amount.twice-x'] }),
      literal(' damage divided as you choose among '),
      choice(literal('those permanents and/or players'), literal('those targets'), literal('them')),
    ),
    ([, amount]) => ({ verb: 'dealDividedDamageInstead', args: { amount } }),
  ),
});

export const DIVIDED_INSTEAD_EFFECT_RULES = [EFFECT_DAMAGE_DIVIDED_INSTEAD].map(quietly);
