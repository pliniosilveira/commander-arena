/**
 * Effect rules of the Eldrazi Unbound deck (Calamity of the Titans, Titan's Presence): the two instructions that read "the revealed card", the card of the hand the additional cost of the spell
 * revealed (CR 701.20a, 118.8, 608.2h): "exile each creature and planeswalker with mana value less than the revealed card's mana value" and "exile target creature if its power is less than or equal
 * to the revealed card's power". The engine's `revealedCard` amount (the face must list the cost that reveals the card: `validateCard` refuses it otherwise).
 */
import { literal, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { NO_PARTS, PERMANENT_TYPES, toFilter, typeChoice } from '../noun/phrases';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, single } from './operands';

const EXILE_EACH_ID = 'effect.exile-each-below-revealed-card';

/**
 * `effect.exile-each-below-revealed-card`: "exile each creature and planeswalker with mana value less than the revealed card's mana value" (CR 202.3, 608.2h): every permanent of one of the types
 * named, whoever controls it, whose mana value is below the mana value the card had as it was revealed. Not read: "or", "other", a controller, "equal to", "or less", "power", another card.
 */
export const EFFECT_EXILE_EACH_BELOW_REVEALED_CARD = defineRule<Clauses>({
  id: EXILE_EACH_ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 202.3 (Mana Value)',
    'CR 608.2h (Resolving Spells and Abilities)',
    'CR 701.20a (Reveal)',
  ],
  examples: [
    "exile each creature and planeswalker with mana value less than the revealed card's mana value",
    "exile each artifact and creature with mana value less than the revealed card's mana value",
  ],
  rejects: [
    "exile each creature or planeswalker with mana value less than the revealed card's mana value",
    "exile each creature and planeswalker with mana value less than or equal to the revealed card's mana value",
    "exile each creature and planeswalker with mana value greater than the revealed card's mana value",
    "exile each creature and planeswalker you control with mana value less than the revealed card's mana value",
    "exile each creature and planeswalker with power less than the revealed card's power",
    "exile each creature and planeswalker with mana value less than the revealed card's",
    "exile each creature and planeswalker with mana value less than that card's mana value",
    "exile each other creature and planeswalker with mana value less than the revealed card's mana value",
  ],
  parse: single(
    EXILE_EACH_ID,
    sequence(
      literal('exile each '),
      typeChoice(PERMANENT_TYPES, false, 'and'),
      literal(" with mana value less than the revealed card's mana value"),
    ),
    ([, types]) => {
      const span = { start: 0, end: 0 };
      const objects: IrNoun = {
        kind: 'noun',
        det: 'each',
        filter: {
          ...toFilter('battlefield', NO_PARTS, ''),
          anyOf: types.map((t) => ({ types: [t], raw: t })),
          manaValueBelowRevealedCard: true,
        },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: EXILE_EACH_ID,
      };
      return { verb: 'exile', args: { objects } };
    },
  ),
});

const EXILE_IF_ID = 'effect.exile-target-if-power-at-most-revealed-card';

/**
 * `effect.exile-target-if-power-at-most-revealed-card`: "exile target creature if its power is less than or equal to the revealed card's power" (CR 208.1, 608.2c, 608.2h): the power of the target
 * is read as the spell resolves, and nothing is exiled when it is greater. Not read: "greater", "less than" alone, "or less", another operand, "mana value", another card.
 */
export const EFFECT_EXILE_TARGET_IF_POWER_AT_MOST_REVEALED_CARD = defineRule<Clauses>({
  id: EXILE_IF_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 208.1 (Power)', 'CR 608.2c (Resolving Spells and Abilities)', 'CR 701.20a (Reveal)'],
  examples: [
    "exile target creature if its power is less than or equal to the revealed card's power",
  ],
  rejects: [
    "exile target creature if its power is less than the revealed card's power",
    "exile target creature if its power is greater than or equal to the revealed card's power",
    "exile target creature if its toughness is less than or equal to the revealed card's toughness",
    "exile target creature if its power is less than or equal to the revealed card's",
    "exile target creature if its power is less than or equal to that card's power",
    "exile target creature if its mana value is less than or equal to the revealed card's mana value",
    'exile target creature',
  ],
  parse: single(
    EXILE_IF_ID,
    sequence(
      literal('exile '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(" if its power is less than or equal to the revealed card's power"),
    ),
    ([, objects]) => ({ verb: 'exileIfPowerAtMostRevealedCard', args: { objects } }),
  ),
});

export const REVEAL_COMPARE_EFFECT_RULES = [
  EFFECT_EXILE_EACH_BELOW_REVEALED_CARD,
  EFFECT_EXILE_TARGET_IF_POWER_AT_MOST_REVEALED_CARD,
].map(quietly);
