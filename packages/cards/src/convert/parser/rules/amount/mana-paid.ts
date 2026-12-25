/**
 * Join forces (CR 207.2c, 107.3c, 608.2c): "where X is the total amount of mana paid this way", the mana every player paid to the `payTogether` before it. The
 * engine gives that total to what follows as its `x`.
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

export const AMOUNT_WHERE_X_MANA_PAID = defineRule<IrAmount>({
  id: 'amount.where-x-mana-paid',
  family: 'amount',
  leading: ['where'],
  cites: ['CR 107.3c (Numbers and Symbols)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['where X is the total amount of mana paid this way'],
  rejects: [
    'where X is the total amount of mana paid',
    'where X is the amount of mana paid this way',
    'where X is the total amount of life paid this way',
    'where X is the total amount of mana spent this way',
    'X is the total amount of mana paid this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/where X is the total amount of mana paid this way(?![\p{L}\p{N}])/u)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return { ok: true, value: { kind: 'x', span: { start: pos, end: r.pos } }, pos: r.pos };
  },
});
