/**
 * Effect rule of the From Cute to Brute deck, group C (Valakut Awakening): "Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one."
 */
import { literal } from '../../combinators';
import { defineRule } from '../registry';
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

export const HAND_BOTTOM_ANY_EFFECT_RULES = [EFFECT_PUT_HAND_BOTTOM_ANY_DRAW_ONE_MORE];
