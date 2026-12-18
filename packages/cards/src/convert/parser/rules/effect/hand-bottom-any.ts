/**
 * Effect rule of the From Cute to Brute deck, group C (Valakut Awakening): "Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one."
 */
import { literal, map, pattern, sequence } from '../../combinators';
import { defineRule } from '../registry';
import { AT_LEAST_TWO } from './library';
import { type Clauses, single } from './operands';

/**
 * `effect.put-hand-bottom-any-draw-one-more`: the controller puts any number of cards (none included) from their hand on the bottom of their library, in the order they choose, then draws
 * that many cards plus one (CR 401.4 Library, 608.2d, 121.1). The engine's `putFromHandOnBottom` with `anyNumber`, then a `draw` of the cards put plus one. Not read: another number or
 * another place, "that many cards" alone, a draw of another size, another player's hand or library.
 */
export const EFFECT_PUT_HAND_BOTTOM_ANY_DRAW_ONE_MORE = defineRule<Clauses>({
  id: 'effect.put-hand-bottom-any-draw-one-more',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 401.4 (Library)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 121.1 (Drawing a Card)',
  ],
  examples: [
    'put any number of cards from your hand on the bottom of your library, then draw that many cards plus one',
  ],
  rejects: [
    'put any number of cards from your hand on the bottom of your library, then draw that many cards',
    'put any number of cards from your hand on the bottom of your library, then draw that many cards plus two',
    'put any number of cards from your hand on top of your library, then draw that many cards plus one',
    'put two cards from your hand on the bottom of your library, then draw that many cards plus one',
    'put any number of cards from your graveyard on the bottom of your library, then draw that many cards plus one',
    'put any number of cards from your hand on the bottom of your library, then draw that many cards plus one cards',
  ],
  parse: single(
    'effect.put-hand-bottom-any-draw-one-more',
    literal(
      'put any number of cards from your hand on the bottom of your library, then draw that many cards plus one',
    ),
    () => ({ verb: 'putHandBottomAnyDrawOneMore', args: {} }),
  ),
});

/**
 * `effect.put-hand-both-top-or-bottom` (Dream Cache): "put two cards from your hand both on top of your library or both on the bottom of your library" (CR 401.4 Library, 608.2d): as the
 * instruction resolves the controller chooses the top or the bottom, then that many cards of their hand and the order they go in. The engine's `chooseOne` of `putFromHandOnTop` and
 * `putFromHandOnBottom` with `count`. Not read: one card, any number, another player's hand or library, a split between the top and the bottom.
 */
export const EFFECT_PUT_HAND_BOTH_TOP_OR_BOTTOM = defineRule<Clauses>({
  id: 'effect.put-hand-both-top-or-bottom',
  family: 'effect',
  leading: ['put'],
  cites: ['CR 401.4 (Library)', 'CR 608.2d (Resolving Spells and Abilities)'],
  examples: [
    'put two cards from your hand both on top of your library or both on the bottom of your library',
    'put three cards from your hand both on top of your library or both on the bottom of your library',
  ],
  rejects: [
    'put a card from your hand both on top of your library or both on the bottom of your library',
    'put any number of cards from your hand both on top of your library or both on the bottom of your library',
    'put two cards from your graveyard both on top of your library or both on the bottom of your library',
    'put two cards from your hand both on top of your library or both on the bottom of target player’s library',
    'put two cards from your hand on top of your library or on the bottom of your library',
  ],
  parse: single(
    'effect.put-hand-both-top-or-bottom',
    map(
      sequence(
        literal('put '),
        AT_LEAST_TWO,
        pattern(
          / cards from your hand both on top of your library or both on the bottom of your library(?![\p{L}\p{N}])/iu,
        ),
      ),
      ([, count]) => count,
    ),
    (count) => ({ verb: 'putFromHandBothTopOrBottom', args: { count } }),
  ),
});

export const HAND_BOTTOM_ANY_EFFECT_RULES = [
  EFFECT_PUT_HAND_BOTTOM_ANY_DRAW_ONE_MORE,
  EFFECT_PUT_HAND_BOTH_TOP_OR_BOTTOM,
];
