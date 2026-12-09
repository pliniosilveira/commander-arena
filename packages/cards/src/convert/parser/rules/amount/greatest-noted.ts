/**
 * Amount rule of Bell Borca, Spectral Sergeant: "equal to the greatest number noted for it this turn" (CR 604.3, 202.3), the number a permanent that notes the mana value of each card put
 * into exile keeps for the turn. The engine's `greatestNoted`, read by the characteristic-defining ability `static.defines-pt` only.
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';

export const AMOUNT_GREATEST_NOTED = defineRule<IrAmount>({
  id: 'amount.greatest-noted',
  family: 'amount',
  leading: ['equal'],
  cites: [
    'CR 604.3 (Handling Static Abilities)',
    'CR 208.2a (Power/Toughness)',
    'CR 202.3 (Mana Value)',
  ],
  examples: ['equal to the greatest number noted for it this turn'],
  rejects: [
    'equal to the greatest number noted for it',
    'equal to the greatest number noted for it this game',
    'equal to the greatest number noted this turn',
    'equal to the greatest number noted for that creature this turn',
    'equal to the number noted for it this turn',
    'equal to the total of the numbers noted for it this turn',
    'equal to the greatest number noted for it this turn plus 1',
    'the greatest number noted for it this turn',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/equal to the greatest number noted for it this turn(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return { ok: true, value: { kind: 'greatestNoted', span: r.value.span }, pos: r.pos };
  },
});

export const GREATEST_NOTED_AMOUNT_RULES = [AMOUNT_GREATEST_NOTED];
