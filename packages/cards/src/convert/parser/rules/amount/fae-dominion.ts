/**
 * Amount rule of the Fae Dominion deck (issue 138): "for each card of the chosen color exiled this way" (Oona, Queen of the Fae).
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, quietly } from '../registry';

/**
 * `amount.for-each-chosen-color-exiled`: "for each card of the chosen color exiled this way" (CR 608.2c, 105.1, 701.13: the cards the instruction before it exiled that have the color
 * a "Choose a color" of the same text chose). It follows a quantity like `amount.for-each` does ("create a token for each card of the chosen color exiled this way"). The engine's
 * `movedCount` with the filter `chosenColor`. The lowering reads it only after an instruction that exiled cards, and `validateCard` only in a text that chooses a color. Not read: another
 * zone ("put into a graveyard"), a card type, "creature cards", "of that color", "each", the plural, "this turn".
 */
export const AMOUNT_FOR_EACH_CHOSEN_COLOR_EXILED = defineRule<IrAmount>({
  id: 'amount.for-each-chosen-color-exiled',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 105.1 (Colors)', 'CR 701.13 (Exile)'],
  examples: ['for each card of the chosen color exiled this way'],
  rejects: [
    'for each card of the chosen color put into a graveyard this way',
    'for each card exiled this way',
    'for each creature card of the chosen color exiled this way',
    'for each card of that color exiled this way',
    'for each cards of the chosen color exiled this way',
    'for each card of the chosen color exiled this turn',
    'for each card of the chosen colors exiled this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each card of the chosen color exiled this way(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'exiledOfChosenColor', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const FAE_DOMINION_AMOUNT_RULES = [AMOUNT_FOR_EACH_CHOSEN_COLOR_EXILED].map(quietly);
