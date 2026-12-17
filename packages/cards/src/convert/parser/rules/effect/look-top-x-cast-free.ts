/**
 * Effect rule of the Scrappy Survivors deck (Perception Bobblehead): "Look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with
 * mana value 3 or less from among them without paying its mana cost. Put the rest on the bottom of your library in a random order."
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrArg, IrNoun } from '../../ir/types';
import { VALUE } from '../amount/value';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.look-top-x-cast-free-mana-value';

/** A fixed mana value limit: digits or a word of one to ten. */
const LIMIT = satisfy(
  family<IrArg>('amount', { only: ['amount.number'] }),
  (a) => a.kind === 'number',
);

/**
 * `effect.look-top-x-cast-free-mana-value`: "look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or less
 * from among them without paying its mana cost. Put the rest on the bottom of your library in a random order" (CR 608.2g, 118.9, 202.3, 401.4, 107.3c: X is what the sentence defines;
 * three sentences that `splitSentences` keeps together). The engine's `lookAtTop` of X cards whose card taken is cast (`take.to: 'castFree'`) from the library, none or one, with a mana
 * value at most the number, the rest on the bottom in a random order. Not read: a count that is not X, a limit that is not a number, a kind of spell, another place for the rest, "any
 * order", a sentence missing.
 */
export const EFFECT_LOOK_TOP_X_CAST_FREE_MANA_VALUE = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 202.3 (Mana Value)',
    'CR 401.4 (Library)',
    'CR 107.3c (Numbers and Symbols)',
  ],
  examples: [
    'look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or less from among them without paying its mana cost. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library, where X is the number of creatures you control. You may cast a spell with mana value two or less from among them without paying its mana cost. Put the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or less from among them without paying its mana cost',
    'look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or less from among them without paying its mana cost. Put the rest into your graveyard',
    'look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or less from among them without paying its mana cost. Put the rest on the bottom of your library in any order',
    'look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or less from among them. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a creature spell with mana value 3 or less from among them without paying its mana cost. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library, where X is the number of Bobbleheads you control. You may cast a spell with mana value 3 or more from among them without paying its mana cost. Put the rest on the bottom of your library in a random order',
    'look at the top three cards of your library. You may cast a spell with mana value 3 or less from among them without paying its mana cost. Put the rest on the bottom of your library in a random order',
  ],
  parse: single(
    RULE,
    sequence(
      literal('look at the top X cards of your library, '),
      family<IrAmount>('amount', { only: ['amount.where-x'] }),
      literal('. you may cast a spell with mana value '),
      LIMIT,
      pattern(
        / or less from among them without paying its mana cost\. put the rest on the bottom of your library in a random order(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, count, , limit]) => {
      const span = count.span;
      const take: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: { notTypes: ['land'], card: true, raw: 'a spell' },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: RULE,
      };
      const flag = (value: boolean) => ({ kind: 'flag' as const, value, span, rule: RULE });
      return {
        verb: 'lookTake',
        args: {
          count,
          take,
          toGraveyard: flag(false),
          ontoBattlefield: flag(false),
          castFree: flag(true),
          manaValueAtMost: limit,
        },
      };
    },
  ),
});

const RULE_AMOUNT = 'effect.look-top-cast-free-mana-value-amount';

/**
 * `effect.look-top-cast-free-mana-value-amount`: "look at the top six cards of your library. You may cast a spell from among them with mana value less than or equal to the greatest
 * power among attacking creatures you control without paying its mana cost. Put the rest on the bottom of your library in a random order" (Cosmic Cube; CR 608.2g, 118.9, 202.3,
 * 401.4): the engine's `lookAtTop` of a fixed number of cards whose card taken is cast (`take.to: 'castFree'`), none or one, with a mana value at most the amount as the ability
 * resolves, the rest on the bottom in a random order. Not read: a kind of spell, another place for the rest, "any order", a sentence missing.
 */
export const EFFECT_LOOK_TOP_CAST_FREE_MANA_VALUE_AMOUNT = defineRule<Clauses>({
  id: RULE_AMOUNT,
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 202.3 (Mana Value)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'look at the top six cards of your library. You may cast a spell from among them with mana value less than or equal to the greatest power among attacking creatures you control without paying its mana cost. Put the rest on the bottom of your library in a random order',
    'look at the top four cards of your library. You may cast a spell from among them with mana value less than or equal to the number of lands you control without paying its mana cost. Put the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'look at the top six cards of your library. You may cast a spell from among them with mana value less than or equal to the greatest power among attacking creatures you control without paying its mana cost',
    'look at the top six cards of your library. You may cast a spell from among them with mana value less than or equal to the greatest power among attacking creatures you control without paying its mana cost. Put the rest on the bottom of your library in any order',
    'look at the top six cards of your library. You may cast a creature spell from among them with mana value less than or equal to the greatest power among attacking creatures you control without paying its mana cost. Put the rest on the bottom of your library in a random order',
    'look at the top six cards of your library. You may cast a spell from among them with mana value greater than or equal to the greatest power among attacking creatures you control without paying its mana cost. Put the rest on the bottom of your library in a random order',
  ],
  parse: single(
    RULE_AMOUNT,
    sequence(
      literal('look at the top '),
      LIMIT,
      literal(
        ' cards of your library. you may cast a spell from among them with mana value less than or equal to ',
      ),
      VALUE(RULE_AMOUNT),
      pattern(
        / without paying its mana cost\. put the rest on the bottom of your library in a random order(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, count, , limit]) => {
      const span = count.span;
      const take: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: { notTypes: ['land'], card: true, raw: 'a spell' },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: RULE_AMOUNT,
      };
      const flag = (value: boolean) => ({ kind: 'flag' as const, value, span, rule: RULE_AMOUNT });
      return {
        verb: 'lookTake',
        args: {
          count,
          take,
          toGraveyard: flag(false),
          ontoBattlefield: flag(false),
          castFree: flag(true),
          manaValueAtMost: limit,
        },
      };
    },
  ),
});

// Read quietly: it starts like the plain look rules, so it must not move the point where a line it does not read stops.
export const LOOK_TOP_X_CAST_FREE_EFFECT_RULES = [
  quietly(EFFECT_LOOK_TOP_X_CAST_FREE_MANA_VALUE),
  quietly(EFFECT_LOOK_TOP_CAST_FREE_MANA_VALUE_AMOUNT),
];
