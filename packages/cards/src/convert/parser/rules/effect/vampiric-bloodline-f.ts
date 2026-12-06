/**
 * Effect rule of group F of the Vampiric Bloodline deck: "Return two of them at random to the battlefield and put the other on the bottom of your library." (Sinister Waltz, after
 * "Choose three target creature cards in your graveyard.", `effect.choose-graveyard-cards`).
 */
import { literal, pattern, sequence } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, operands, single } from './operands';

const ID = 'effect.return-two-of-them-at-random-put-other-on-bottom';

/**
 * `effect.return-two-of-them-at-random-put-other-on-bottom`: "return two of them at random to the battlefield and put the other on the bottom of your library" (CR 608.2c: "them" are
 * the cards the spell targeted; CR 110.2a: they enter under the control of the player who returns them; CR 401.4: the other card goes to the bottom of its owner's library). The two
 * are picked by the game's seeded random generator, nobody choosing: the engine's `randomSplit`. Both instructions are one clause because the card the second one moves is what the first
 * one left. Not read: another number, a choice (no "at random"), another zone, a rider ("tapped"), a second instruction after it, "put them" or the top of the library.
 */
export const EFFECT_RETURN_TWO_OF_THEM_AT_RANDOM = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'return two of them at random to the battlefield and put the other on the bottom of your library',
    'Return two of them at random to the battlefield and put the other on the bottom of your library',
  ],
  rejects: [
    'return one of them at random to the battlefield and put the other on the bottom of your library',
    'return three of them at random to the battlefield and put the other on the bottom of your library',
    'return two of them to the battlefield and put the other on the bottom of your library',
    'return two of them at random to your hand and put the other on the bottom of your library',
    'return two of them at random to the battlefield tapped and put the other on the bottom of your library',
    'return two of them at random to the battlefield and put the other on top of your library',
    'return two of them at random to the battlefield and put the other into your graveyard',
    'return two of them at random to the battlefield and put the other on the bottom of your library and draw a card',
    'return two of them at random to the battlefield',
    'return two of those cards at random to the battlefield and put the other on the bottom of your library',
  ],
  parse: single(
    ID,
    sequence(
      literal('return two of '),
      operands(['noun.them'], ID),
      pattern(
        / at random to the battlefield and put the other on the bottom of your library(?![\p{L}\p{N}])(?! and\b| then\b|,)/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'returnTwoOfThemAtRandom', args: { objects } }),
  ),
});

export const VAMPIRIC_BLOODLINE_F_EFFECT_RULES = [EFFECT_RETURN_TWO_OF_THEM_AT_RANDOM];
