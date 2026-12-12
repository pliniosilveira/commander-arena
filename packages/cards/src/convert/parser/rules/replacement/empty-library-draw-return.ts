/**
 * Replacement rule of the Warhammer 40,000 Necron Dynasties deck program (issue 162): "If you would draw a card while your library has no cards in it, instead return a
 * creature card from your graveyard to the battlefield. If you can't, you lose the game." (Out of the Tombs; CR 614.1a, 614.11, 121.6a, 104.3).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { graveyardPhrase } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.empty-library-draw-return`: "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the
 * battlefield. If you can't, you lose the game." (CR 614.1a, 614.11, 121.6a, 104.3b): every draw of the controller with an empty library puts a card of the kind from
 * their graveyard onto the battlefield instead, or makes them lose the game when none is there. The engine's `emptyLibraryDrawReturn`. Not read: another player, a library
 * that is not empty, another consequence of failing ("you win the game", "draw a card"), a target, a hand, another zone, a missing period or "instead".
 */
export const REPLACEMENT_EMPTY_LIBRARY_DRAW_RETURN = defineRule<IrAbility>({
  id: 'replacement.empty-library-draw-return',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.11 (Replacement Effects)',
    'CR 121.6a (Drawing a Card)',
    'CR 104.3b (Ending the Game)',
  ],
  examples: [
    "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the battlefield. If you can't, you lose the game.",
  ],
  rejects: [
    "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the battlefield. If you can't, you lose the game",
    "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the battlefield. If you can't, you win the game.",
    'If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to the battlefield.',
    "If you would draw a card while your library has no cards in it, instead return a creature card from your graveyard to your hand. If you can't, you lose the game.",
    "If an opponent would draw a card while their library has no cards in it, instead return a creature card from your graveyard to the battlefield. If you can't, you lose the game.",
    "If you would draw a card, instead return a creature card from your graveyard to the battlefield. If you can't, you lose the game.",
    "If you would draw a card while your library has no cards in it, instead return target creature card from your graveyard to the battlefield. If you can't, you lose the game.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.empty-library-draw-return';
    const r = sequence(
      pattern(
        /if you would draw a card while (?:your library has no cards in it|there are no cards in your library), instead return an? /iu,
      ),
      spanned(
        satisfy(
          graveyardPhrase(false, 'from', undefined, true),
          (filter) => filter.controller === 'you',
        ),
      ),
      literal(' to the battlefield. '),
      pattern(/if you can(?:'|’)t, you lose the game(?![\p{L}\p{N}])/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, card] = r.value;
    const span = { start: pos, end: r.pos };
    const cards: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { ...card.value, controller: 'you', card: true },
      upTo: false,
      plural: false,
      other: false,
      span: card.span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'emptyLibraryDrawReturn',
      args: { cards },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const EMPTY_LIBRARY_DRAW_RETURN_REPLACEMENT_RULES = [
  REPLACEMENT_EMPTY_LIBRARY_DRAW_RETURN,
].map(quietly);
