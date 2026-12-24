/**
 * Disaster Radius (CR 107.3c, 608.2h, 701.20a): "where X is the revealed card's mana value", the card of the hand the spell's additional cost revealed, as it was revealed. The engine's
 * `revealedCard` amount (the face must list the cost that reveals it: `validateCard` refuses it otherwise).
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

export const AMOUNT_WHERE_X_REVEALED_CARD = defineRule<IrAmount>({
  id: 'amount.where-x-revealed-card',
  family: 'amount',
  leading: ['where'],
  cites: [
    'CR 107.3c (Numbers and Symbols)',
    'CR 608.2h (Resolving Spells and Abilities)',
    'CR 701.20a (Reveal)',
  ],
  examples: ["where X is the revealed card's mana value", "where X is the revealed card's power"],
  rejects: [
    "where X is the revealed card's toughness",
    "where X is that card's mana value",
    "where X is the discarded card's mana value",
    'where X is the number of revealed cards',
    'where X is the total mana value of the revealed cards',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/where X is the revealed card['’]s (mana value|power)(?![\p{L}\p{N}])/u)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const stat = r.value[1] === 'power' ? 'power' : 'manaValue';
    return {
      ok: true,
      value: { kind: 'revealedCard', stat, span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const REVEALED_CARD_AMOUNT_RULES = [AMOUNT_WHERE_X_REVEALED_CARD];
