/**
 * Replacement rule of the Enduring Enchantments deck (Abundance): "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library
 * until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order." (CR 614.1a, 616.1,
 * 701.20, 401.4). The engine's `drawRevealUntil`: an optional replacement of each card its controller would draw.
 */
import { choice, literal, map, sequence } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { flag } from '../effect/dragons';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.draw-reveal-until';

/**
 * `replacement.draw-reveal-until`: "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the
 * chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order." (CR 614.1a, 616.1, 701.20, 401.4). Not read: a
 * replacement of the draws of another player, a mandatory one (no "you may"), another kind than land or nonland, the other cards in another place or in a fixed order, a missing period
 * or "instead".
 */
export const REPLACEMENT_DRAW_REVEAL_UNTIL = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
    'CR 701.20 (Reveal)',
    'CR 401.4 (Libraries)',
  ],
  examples: [
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order.',
    // Pavel Chekov, First Posting (CR 401.4): the seeded generator orders the cards, not their owner.
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in a random order.',
  ],
  rejects: [
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order',
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind.',
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the top of your library in any order.',
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library.',
    'If you would draw a card, instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order.',
    'If an opponent would draw a card, they may instead choose land or nonland and reveal cards from the top of their library until they reveal a card of the chosen kind. Put that card into their hand and put all other cards revealed this way on the bottom of their library in any order.',
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in a random order',
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in random order.',
    'If you would draw a card, you may instead choose a creature or noncreature and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal(
        'if you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind',
      ),
      literal('.'),
      literal(
        ' put that card into your hand and put all other cards revealed this way on the bottom of your library in ',
      ),
      choice(
        map(literal('any order'), () => false),
        map(literal('a random order'), () => true),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'drawRevealUntil',
      args: r.value[3] ? { random: flag(ID, true, span) } : {},
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: r.pos };
  },
});

export const DRAW_REVEAL_REPLACEMENT_RULES = [REPLACEMENT_DRAW_REVEAL_UNTIL].map(quietly);
