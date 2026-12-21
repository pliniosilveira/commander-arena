/**
 * Effect rule of the From Cute to Brute deck, group C (Plargg, Dean of Chaos): "Reveal cards from the top of your library until you reveal a nonlegendary, nonland card with mana value 3 or
 * less. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order."
 */
import { literal, optional, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { comparisonSuffix, withComparison } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { TAKEN_CARD } from './library';
import { type Clauses, single } from './operands';

/**
 * `effect.reveal-until-may-cast`: "reveal cards from the top of your library until you reveal a nonlegendary, nonland card with mana value 3 or less. You may cast that card without paying
 * its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order" (CR 701.20 Reveal, 608.2g, 118.9, 401.4, 401.5, 202.3). Three sentences that `splitSentences` keeps
 * together: the cards are revealed until one of the kind shows up (the library to its end when none does), the controller may cast the card found without paying its mana cost, and
 * every card revealed that was not cast goes on the bottom in a random order (the card found too, when it was not cast). Nothing is moved by the reveal itself. The engine's `revealUntil` with
 * `put: 'none'` and `rest: 'stay'`, the `castFree` of the card found, then `bottomRevealed`. Not read: another player's library, a count of cards, another place for the rest, "if you don't", a rider.
 */
export const EFFECT_REVEAL_UNTIL_MAY_CAST = defineRule<Clauses>({
  id: 'effect.reveal-until-may-cast',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 401.4 (Library)',
    'CR 202.3 (Mana Value)',
  ],
  examples: [
    'reveal cards from the top of your library until you reveal a nonlegendary, nonland card with mana value 3 or less. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a nonland card. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a creature card with mana value 4 or less. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal cards from the top of your library until you reveal a nonland card. You may cast that card without paying its mana cost. Put the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a nonland card. You may cast that card without paying its mana cost',
    'reveal cards from the top of your library until you reveal a nonland card. Cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a nonland card. You may cast that card. Put all revealed cards not cast this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a nonland card. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in any order',
    "reveal cards from the top of your library until you reveal a nonland card. You may cast that card without paying its mana cost. If you don't, put it into your hand. Put all revealed cards not cast this way on the bottom of your library in a random order",
    'reveal cards from the top of your library until you reveal two nonland cards. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order',
    'reveal cards from the top of target player’s library until you reveal a nonland card. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a nonland card with power 3 or less. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order',
  ],
  parse: single(
    'effect.reveal-until-may-cast',
    sequence(
      literal('reveal cards from the top of your library until you reveal '),
      TAKEN_CARD,
      optional(comparisonSuffix(['manaValue']), undefined),
      literal(
        '. you may cast that card without paying its mana cost. put all revealed cards not cast this way on the bottom of your library in a random order',
      ),
    ),
    ([, card, comparison]) => {
      const noun: IrNoun = {
        ...card,
        filter: withComparison(card.filter, comparison),
        upTo: false,
        plural: false,
      };
      return { verb: 'revealUntilMayCast', args: { card: noun } };
    },
  ),
});

/**
 * `effect.reveal-until-may-put-rest-bottom`: "reveal cards from the top of your library until you reveal a nonland permanent card. You may put that card onto the battlefield. Then put all cards
 * revealed this way that weren't put onto the battlefield on the bottom of your library in a random order" (Genesis Storm; CR 701.20 Reveal, 303.4f, 401.4, 401.5). Three sentences that
 * `splitSentences` keeps together: the cards are revealed until one of the kind shows up (the library to its end when none does), the controller may put the card found onto the battlefield,
 * and every card revealed that was not put there goes on the bottom in a random order (the card found too, when it was not put). The engine's `revealUntil` with `put: 'none'` and
 * `rest: 'stay'`, a `may` move of the card found onto the battlefield, then `bottomRevealed`. Not read: another player's library, a count of cards, another place for the rest, "if you don't",
 * a rider, another place for the card found.
 */
export const EFFECT_REVEAL_UNTIL_MAY_PUT_REST_BOTTOM = defineRule<Clauses>({
  id: 'effect.reveal-until-may-put-rest-bottom',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 303.4f (Aura Spells)',
    'CR 401.4 (Library)',
    'CR 401.5 (Library)',
  ],
  examples: [
    "reveal cards from the top of your library until you reveal a nonland permanent card. you may put that card onto the battlefield. then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order",
    "reveal cards from the top of your library until you reveal a creature card. you may put that card onto the battlefield. then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order",
  ],
  rejects: [
    "reveal cards from the top of your library until you reveal a nonland permanent card. you may put that card onto the battlefield. then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in any order",
    'reveal cards from the top of your library until you reveal a nonland permanent card. you may put that card onto the battlefield',
    "reveal cards from the top of your library until you reveal a nonland permanent card. put that card onto the battlefield. then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order",
    "reveal cards from the top of your library until you reveal a nonland permanent card. you may put that card into your hand. then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order",
    "reveal cards from the top of your library until you reveal two nonland permanent cards. you may put that card onto the battlefield. then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order",
    "reveal cards from the top of target player’s library until you reveal a nonland permanent card. you may put that card onto the battlefield. then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order",
    "reveal cards from the top of your library until you reveal a nonland permanent card. you may put that card onto the battlefield. if you don't, put it into your hand. then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order",
  ],
  parse: single(
    'effect.reveal-until-may-put-rest-bottom',
    sequence(
      literal('reveal cards from the top of your library until you reveal '),
      TAKEN_CARD,
      optional(comparisonSuffix(['manaValue']), undefined),
      literal(
        ". you may put that card onto the battlefield. then put all cards revealed this way that weren't put onto the battlefield on the bottom of your library in a random order",
      ),
    ),
    ([, card, comparison]) => {
      const noun: IrNoun = {
        ...card,
        filter: withComparison(card.filter, comparison),
        upTo: false,
        plural: false,
      };
      return { verb: 'revealUntilMayPutRestBottom', args: { card: noun } };
    },
  ),
});

/**
 * `effect.reveal-until-mana-value-branch`: "reveal cards from the top of your library until you reveal a creature card. If its mana value is less than or equal to the number of lands you
 * control, put it onto the battlefield. Otherwise, put it into your hand. Put the rest on the bottom of your library in a random order" (Part in Friendship; CR 701.20 Reveal, 202.3 and
 * 202.3e: the mana value of the card found, an {X} counting 0 in the library, 608.2c: the test is read as the instruction runs, 401.4). Four sentences that `splitSentences` keeps together.
 * The engine's `revealUntil` that moves nothing (`put: 'none'`; the rest go to the bottom in a random order), then a `conditional` on the mana value of the card found (`moved`) that puts it
 * onto the battlefield, or else into the hand. Not read: another player's library, a count of cards, a "may", another test, another place for either branch or for the rest.
 */
export const EFFECT_REVEAL_UNTIL_MANA_VALUE_BRANCH = defineRule<Clauses>({
  id: 'effect.reveal-until-mana-value-branch',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 202.3 (Mana Value)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'reveal cards from the top of your library until you reveal a creature card. If its mana value is less than or equal to the number of lands you control, put it onto the battlefield. Otherwise, put it into your hand. Put the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a nonland permanent card. if its mana value is less than or equal to the number of creatures you control, put it onto the battlefield. otherwise, put it into your hand. put the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal cards from the top of your library until you reveal a creature card. If its mana value is less than or equal to the number of lands you control, put it onto the battlefield. Otherwise, put it into your hand',
    'reveal cards from the top of your library until you reveal a creature card. If its mana value is less than or equal to the number of lands you control, you may put it onto the battlefield. Otherwise, put it into your hand. Put the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a creature card. If its mana value is greater than or equal to the number of lands you control, put it onto the battlefield. Otherwise, put it into your hand. Put the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a creature card. If its mana value is less than or equal to the number of lands you control, put it into your hand. Otherwise, put it onto the battlefield. Put the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a creature card. If its mana value is less than or equal to the number of lands you control, put it onto the battlefield. Otherwise, put it into your graveyard. Put the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a creature card. If its mana value is less than or equal to the number of lands you control, put it onto the battlefield. Otherwise, put it into your hand. Put the rest on the bottom of your library in any order',
    'reveal cards from the top of your library until you reveal two creature cards. If its mana value is less than or equal to the number of lands you control, put it onto the battlefield. Otherwise, put it into your hand. Put the rest on the bottom of your library in a random order',
    'reveal cards from the top of target player’s library until you reveal a creature card. If its mana value is less than or equal to the number of lands you control, put it onto the battlefield. Otherwise, put it into your hand. Put the rest on the bottom of your library in a random order',
  ],
  parse: single(
    'effect.reveal-until-mana-value-branch',
    sequence(
      literal('reveal cards from the top of your library until you reveal '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal('. if its mana value is less than or equal to '),
      family<IrAmount>('amount'),
      pattern(
        /, put it onto the battlefield\. otherwise, put it into your hand\. put the rest on the bottom of your library in a random order(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, card, , limit]) => ({
      verb: 'revealUntilManaValueBranch',
      args: { card: { ...card, upTo: false, plural: false }, limit },
    }),
  ),
});

export const REVEAL_UNTIL_CAST_EFFECT_RULES = [
  EFFECT_REVEAL_UNTIL_MAY_CAST,
  EFFECT_REVEAL_UNTIL_MAY_PUT_REST_BOTTOM,
  EFFECT_REVEAL_UNTIL_MANA_VALUE_BRANCH,
];
