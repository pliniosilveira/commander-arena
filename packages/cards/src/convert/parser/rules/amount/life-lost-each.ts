/**
 * Amount rule of the Obeka deck (Blood Tyrant): "for each 1 life lost this way" (CR 119.3, 608.2c): the life the `loseLife` instructions before it in the same text made players lose.
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-life-lost-this-way`: "for each 1 life lost this way" (CR 119.3, 608.2c): one for each point of life the instructions before it in the same text made players lose,
 * the engine's `lifeLostThisWay` (the lowering and `validateCard` refuse it without a `loseLife` before it). Not read: another number of life, "this turn", a missing "this way".
 */
export const AMOUNT_FOR_EACH_LIFE_LOST_THIS_WAY = defineRule<IrAmount>({
  id: 'amount.for-each-life-lost-this-way',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 119.3 (Life)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['for each 1 life lost this way'],
  rejects: [
    'for each 2 life lost this way',
    'for each 1 life lost this turn',
    'for each 1 life lost',
    'for each life lost this way',
    'for each 1 life gained this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each 1 life lost this way(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'lifeLostThisWay', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const LIFE_LOST_EACH_AMOUNT_RULES = [AMOUNT_FOR_EACH_LIFE_LOST_THIS_WAY];
