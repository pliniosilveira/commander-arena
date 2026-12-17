/**
 * Effect rule of the From Cute to Brute deck, group C (Plargg, Dean of Chaos): "Reveal cards from the top of your library until you reveal a nonlegendary, nonland card with mana value 3 or
 * less. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order."
 */
import { literal, optional, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { comparisonSuffix, withComparison } from '../noun/phrases';
import { defineRule } from '../registry';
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

export const REVEAL_UNTIL_CAST_EFFECT_RULES = [
  EFFECT_REVEAL_UNTIL_MAY_CAST,
  EFFECT_REVEAL_UNTIL_MAY_PUT_REST_BOTTOM,
];
