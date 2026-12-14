/**
 * Replacement rule of the Laboratory Maniac card: "If you would draw a card while your library has no cards in it, you win the game instead." (CR 614.1a, 614.11, 121.6a,
 * 104.2b: an effect that replaces a card draw, applied even when the library has no cards in it).
 */
import { literal, optional, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrCondition } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.win-instead-of-draw`: "If you would draw a card while your library has no cards in it, you win the game instead." (CR 614.1a, 614.11, 121.6a, 104.2b: every card
 * draw of the controller of the permanent, while the condition holds as the draw would happen, is replaced by the controller winning the game). The engine's `winInsteadOfDraw`.
 * Not read: another player ("If an opponent would draw a card"), another consequence ("you lose the game instead", "skip that draw instead"), a count ("If you would draw two
 * cards"), a condition the condition family does not read, a "while" with a condition the engine cannot read at a draw, more after the sentence, a missing period.
 */
export const REPLACEMENT_WIN_INSTEAD_OF_DRAW = defineRule<IrAbility>({
  id: 'replacement.win-instead-of-draw',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.11 (Replacement Effects)',
    'CR 121.6 (Drawing a Card)',
    'CR 104.2b (Ending the Game)',
  ],
  examples: [
    'If you would draw a card while your library has no cards in it, you win the game instead.',
    'If you would draw a card while there are no cards in your library, you win the game instead.',
    'If you would draw a card, you win the game instead.',
  ],
  rejects: [
    'If you would draw a card while your library has no cards in it, you win the game instead',
    'If you would draw a card while your library has no cards in it, you win the game.',
    'If you would draw a card while your library has no cards in it, you lose the game instead.',
    'If you would draw a card while your library has no cards in it, skip that draw instead.',
    'If an opponent would draw a card while their library has no cards in it, they win the game instead.',
    'If you would draw two cards while your library has no cards in it, you win the game instead.',
    'If you would draw a card while you control a creature, you win the game instead.',
    'If you would draw a card while, you win the game instead.',
    'If you would draw a card while your library has no cards in it, you win the game instead. Draw a card.',
    'If you would draw a card while your library has no cards in it, target player wins the game instead.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.win-instead-of-draw';
    const r = sequence(
      literal('if you would draw a card'),
      optional(
        sequence(
          literal(' while '),
          spanned(family<IrCondition>('condition', { only: ['condition.cards-in-library'] })),
        ),
        null,
      ),
      pattern(/, you win the game instead(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, when] = r.value;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'winInsteadOfDraw',
      args: {},
      optional: false,
      ...(when === null ? {} : { condition: when[1].value }),
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const WIN_INSTEAD_OF_DRAW_REPLACEMENT_RULES = [REPLACEMENT_WIN_INSTEAD_OF_DRAW].map(quietly);
