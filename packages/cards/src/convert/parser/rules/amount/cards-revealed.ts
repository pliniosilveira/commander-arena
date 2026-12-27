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

/**
 * `amount.where-x-cards-revealed-this-way`: "where X is the number of cards revealed this way" (Scent of Ivy, Nightshade Seer; CR 701.20a, 107.3, 608.2c) in a "where X is" of a sentence after
 * "reveal any number of green cards in your hand": the cards that reveal named, which the engine counts as `movedCount`. The lowering refuses it unless the instruction before it chose
 * cards of the hand. Not read: another kind of card, "you revealed", a count in front.
 */
export const AMOUNT_WHERE_X_CARDS_REVEALED_THIS_WAY = defineRule<IrAmount>({
  id: 'amount.where-x-cards-revealed-this-way',
  family: 'amount',
  leading: ['where'],
  cites: ['CR 701.20a (Reveal)', 'CR 107.3 (X)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['where X is the number of cards revealed this way'],
  rejects: [
    'where X is the number of cards revealed',
    'where X is the number of creature cards revealed this way',
    'where X is the number of cards you revealed this way',
    'where X is the number of card revealed this way',
    'the number of cards revealed this way',
    'where X is the number of cards revealed this way plus 1',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/where X is the number of cards revealed this way(?![\p{L}\p{N}])(?! plus\b)/u),
    )(ctx, pos);
    if (!r.ok) return r;
    return { ok: true, value: { kind: 'movedCount', span: r.value.span }, pos: r.pos };
  },
});

export const CARDS_REVEALED_AMOUNT_RULES = [AMOUNT_CARDS_REVEALED_THIS_WAY];

/** The "where X is" rule of the reveal from the hand, registered with the other "where X is ... this way" rules (before `amount.where-x`). */
export const WHERE_X_CARDS_REVEALED_AMOUNT_RULES = [AMOUNT_WHERE_X_CARDS_REVEALED_THIS_WAY];
