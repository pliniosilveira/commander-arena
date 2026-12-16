/**
 * `effect.draw-gap-to-most`: "Each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference." (Tales of the Ancestors; CR 121.1,
 * 402.1, 608.2c, 101.4): every player whose hand is smaller than the biggest hand draws as many cards as they lack, each counted for that player. The lowering is
 * `lower/draw-gap-to-most.ts`. Not read: "each opponent", another count than the cards in hand, "more", "up to", a second instruction, a different noun after "draws".
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.draw-gap-to-most';

export const EFFECT_DRAW_GAP_TO_MOST = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 121.1 (Drawing a Card)',
    'CR 402.1 (Hand)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 101.4 (APNAP Order)',
  ],
  examples: [
    'each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference',
  ],
  rejects: [
    'each player with more cards in hand than the player with the most cards in hand draws cards equal to the difference',
    'each opponent with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference',
    'each player with fewer cards in hand than the player with the most cards in hand draws a card',
    'each player with fewer cards in hand than the player with the most cards in hand discards cards equal to the difference',
    'each player with fewer lands than the player with the most lands draws cards equal to the difference',
    'each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference and gains 1 life',
  ],
  parse: single(
    ID,
    spanned(
      pattern(
        /each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
      ),
    ),
    () => ({ verb: 'drawGapToMost', args: {} }),
  ),
});

export const DRAW_GAP_TO_MOST_EFFECT_RULES = [EFFECT_DRAW_GAP_TO_MOST];
