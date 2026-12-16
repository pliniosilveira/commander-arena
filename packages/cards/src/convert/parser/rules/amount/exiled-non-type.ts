/**
 * Amount rule of Pako, Arcane Retriever: "for each noncreature card exiled this way" (CR 608.2c, 205.2, 701.13).
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, quietly } from '../registry';

/**
 * `amount.for-each-non-type-card-exiled`: "for each noncreature card exiled this way", "for each nonland card exiled this way" (CR 608.2c, 205.2, 701.13): the cards the instruction before it
 * exiled that are not of the card type. The engine's `movedCount` with the filter `notTypes`. The lowering reads it only after an instruction that exiled cards. Not read: a card type itself
 * ("creature card"), "nonbasic" or another quality, two exclusions, the plural, another zone ("put into a graveyard"), "this turn".
 */
export const AMOUNT_FOR_EACH_NON_TYPE_CARD_EXILED = defineRule<IrAmount>({
  id: 'amount.for-each-non-type-card-exiled',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 205.2 (Card Types)',
    'CR 701.13 (Exile)',
  ],
  examples: [
    'for each noncreature card exiled this way',
    'for each nonland card exiled this way',
    'for each nonartifact card exiled this way',
  ],
  rejects: [
    'for each creature card exiled this way',
    'for each noncreature cards exiled this way',
    'for each noncreature card put into a graveyard this way',
    'for each noncreature card exiled this turn',
    'for each nonbasic card exiled this way',
    'for each noncreature exiled this way',
    'for each non creature card exiled this way',
    'for each noncreature, nonland card exiled this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each non(artifact|battle|creature|enchantment|land|planeswalker|instant|sorcery) card exiled this way(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'exiledNonType',
        type: (r.value[1] ?? '').toLowerCase(),
        span: { start: pos, end: r.pos },
      },
      pos: r.pos,
    };
  },
});

export const EXILED_NON_TYPE_AMOUNT_RULES = [AMOUNT_FOR_EACH_NON_TYPE_CARD_EXILED].map(quietly);
