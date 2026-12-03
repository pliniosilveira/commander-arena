/**
 * Amount rule of the Lorehold Legacies deck (Audacious Reshapers): "equal to the number of cards revealed this way" after "reveal cards from the top of your library until you reveal ...".
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `amount.cards-revealed-this-way`: "equal to the number of cards revealed this way" (CR 701.20a, 608.2c): every card the reveal-until instruction before it revealed, the card found
 * included, which the engine counts as `thisWay` `cardsRevealed`. The lowering refuses it unless a `revealUntil` of the same text comes before it. Not read: without "equal to", another
 * kind of card ("creature cards revealed"), another wording ("revealed", "cards you revealed"), a count in front ("twice").
 */
export const AMOUNT_CARDS_REVEALED_THIS_WAY = defineRule<IrAmount>({
  id: 'amount.cards-revealed-this-way',
  family: 'amount',
  leading: ['equal'],
  cites: ['CR 701.20a (Reveal)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['equal to the number of cards revealed this way'],
  rejects: [
    'equal to the number of cards revealed',
    'the number of cards revealed this way',
    'equal to the number of creature cards revealed this way',
    'equal to the number of cards you revealed this way',
    'equal to the number of card revealed this way',
    'equal to the number of cards revealed this way plus 1',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/equal to the number of cards revealed this way(?![\p{L}\p{N}])/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'thisWay', what: 'cardsRevealed', words: ['card'], span: r.value.span },
      pos: r.pos,
    };
  },
});

export const CARDS_REVEALED_AMOUNT_RULES = [AMOUNT_CARDS_REVEALED_THIS_WAY];
