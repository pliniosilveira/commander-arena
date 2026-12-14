/**
 * Effect rule of Vault 21: House Gambit: reveal up to some cards of a kind from your hand.
 */
import { literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const REVEAL_ID = 'effect.reveal-up-to-cards-from-your-hand';

/**
 * `effect.reveal-up-to-cards-from-your-hand`: "reveal up to five nonland cards from your hand" (Vault 21: House Gambit; CR 701.20a, 701.20b, 608.2d): the controller chooses that many
 * cards, or fewer, none included, of the kind the text names (any card, or a nonland card) from their hand and shows them to every player; they stay in the hand and are what "those
 * cards" and "revealed this way" name afterwards. The engine's `handCards` with `upTo`, `reveal` and, for "nonland", a `filter`. Not read: a number of one in the plural, another kind of
 * card, another player's hand, a trailing instruction.
 */
export const EFFECT_REVEAL_UP_TO_CARDS_FROM_HAND = defineRule<Clauses>({
  id: REVEAL_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 701.20b (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'reveal up to five nonland cards from your hand',
    'reveal up to three cards from your hand',
    'reveal up to two nonland cards from your hand',
  ],
  rejects: [
    'reveal up to one cards from your hand',
    'reveal up to five creature cards from your hand',
    'reveal up to five nonland cards from their hand',
    'reveal up to five nonland cards from your graveyard',
    'reveal up to five nonland cards from your hand and discard them',
    'reveal up to five nonland cards from your hand, then draw a card',
    'reveal five nonland cards from your hand',
    'reveal up to cards from your hand',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('reveal up to '),
      spanned(satisfy(quantity, (n) => n >= 2)),
      map(
        pattern(/ (nonland )?cards from your hand(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
        (m) => m[1] !== undefined,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, counted, nonland] = r.value;
    const count: IrAmount = { kind: 'number', value: counted.value, span: counted.span };
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          REVEAL_ID,
          'revealUpToFromHand',
          { count, nonland: flag(REVEAL_ID, nonland, span) },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const REVEAL_FROM_HAND_EFFECT_RULES = [EFFECT_REVEAL_UP_TO_CARDS_FROM_HAND].map(quietly);
