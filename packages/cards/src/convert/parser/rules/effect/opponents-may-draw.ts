/**
 * `effect.opponents-may-draw`: "each other player may draw a card" (Explosion of Riches, CR 608.2d, 101.4, 121.1, 102.2): every opponent, in turn order, chooses whether to draw one card;
 * the engine's `playersMay` of a `draw` the player asked does. It follows another instruction of the same sentence ("Draw a card, then each other player may draw a card."). Not read:
 * "each player", a number of cards other than one ("two cards", "up to"), a single player, "may" missing, words after it.
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

export const EFFECT_OPPONENTS_MAY_DRAW = defineRule<Clauses>({
  id: 'effect.opponents-may-draw',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 101.4 (Handling Simultaneous Decisions)',
    'CR 121.1 (Drawing a Card)',
  ],
  examples: ['each other player may draw a card'],
  rejects: [
    'each player may draw a card',
    'each other player may draw two cards',
    'each other player may draw up to one card',
    'each other player draws a card',
    'each other player may draw a card from their graveyard',
    'target opponent may draw a card',
    'each other player may draw cards',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/each other player may draw a card(?![\p{L}\p{N}'’])/iu)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause('effect.opponents-may-draw', 'opponentsMayDraw', {}, span)],
      pos: r.pos,
    };
  },
});

export const OPPONENTS_MAY_DRAW_EFFECT_RULES = [EFFECT_OPPONENTS_MAY_DRAW];
