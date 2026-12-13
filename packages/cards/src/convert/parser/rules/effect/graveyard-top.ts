/**
 * Effect rule of the Gisa and Geralf deck (Stillness in Motion): "put five cards from your graveyard on top of your library in any order".
 */
import { literal, map, pattern, sequence } from '../../combinators';
import { defineRule } from '../registry';
import { AT_LEAST_TWO } from './library';
import { type Clauses, single } from './operands';

const ID = 'effect.put-graveyard-top';

/**
 * `effect.put-graveyard-top`: "put five cards from your graveyard on top of your library in any order" (CR 401.4 Library: cards put on top of a library at the same time are arranged by
 * their owner; CR 404.1 Graveyard; CR 608.2d). The controller chooses the cards of their own graveyard, all of them when it holds fewer, and the order they go on top in. The engine's
 * `putFromGraveyardOnTop`. Not read: one card, a missing "in any order", another place (the bottom, a hand), another player's graveyard or library, "up to", "any number", a card with a type.
 */
export const EFFECT_PUT_GRAVEYARD_TOP = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 401.4 (Library)',
    'CR 404.1 (Graveyard)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'put five cards from your graveyard on top of your library in any order',
    'put two cards from your graveyard on top of your library in any order',
    'put 3 cards from your graveyard on top of your library in any order',
  ],
  rejects: [
    'put five cards from your graveyard on top of your library',
    'put a card from your graveyard on top of your library in any order',
    'put five cards from your graveyard on the bottom of your library in any order',
    'put five cards from your graveyard into your hand',
    'put five cards from your hand on top of your library in any order',
    'put up to five cards from your graveyard on top of your library in any order',
    'put any number of cards from your graveyard on top of your library in any order',
    'put five creature cards from your graveyard on top of your library in any order',
    'put five cards from a graveyard on top of your library in any order',
    'put five cards from your graveyard on top of target player’s library in any order',
  ],
  parse: single(
    ID,
    map(
      sequence(
        literal('put '),
        AT_LEAST_TWO,
        pattern(/ cards from your graveyard on top of your library in any order(?![\p{L}\p{N}])/iu),
      ),
      ([, count]) => count,
    ),
    (count) => ({ verb: 'putFromGraveyardOnTop', args: { count } }),
  ),
});

export const GRAVEYARD_TOP_EFFECT_RULES = [EFFECT_PUT_GRAVEYARD_TOP];
