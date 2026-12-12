/**
 * Amount of the graveyards with a number of cards (Master's Councillors): "for each graveyard with seven or more cards in it". The engine's `graveyardsWithAtLeast` (CR 404.1, 613.4c, 611.3a).
 */
import { fail, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { NUMBER_WORDS } from './number-words';

/**
 * `amount.for-each-graveyard-with-cards`: "for each graveyard with seven or more cards in it" (CR 404.1, 611.3a): every player's graveyard that holds that many cards or more, counted as
 * the amount is read (a static ability reads it continuously). Read only by a static ability's "gets +N/+N for each" (`static.pt-count`). Not read: "for each graveyard" alone, "fewer",
 * a number with no "or more", "your graveyard", "graveyards" (plural), a count of one, "with seven or more cards" with no "in it".
 */
export const AMOUNT_FOR_EACH_GRAVEYARD_WITH_CARDS = defineRule<IrAmount>({
  id: 'amount.for-each-graveyard-with-cards',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 404.1 (Graveyard)',
    'CR 611.3a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'for each graveyard with seven or more cards in it',
    'for each graveyard with ten or more cards in it',
    'for each graveyard with 7 or more cards in it',
  ],
  rejects: [
    'for each graveyard',
    'for each graveyard with seven cards in it',
    'for each graveyard with seven or fewer cards in it',
    'for each graveyard with seven or more cards',
    'for each graveyards with seven or more cards in it',
    'for each graveyard with one or more cards in it',
    'for each graveyard with a card in it',
    'for each opponent with seven or more cards in their graveyard',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `for each graveyard with (\\d+|${NUMBER_WORDS.join('|')}) or more cards in it(?![\\p{L}\\p{N}])`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value.value[1] ?? '').toLowerCase();
    const index = (NUMBER_WORDS as readonly string[]).indexOf(word);
    const atLeast = index >= 0 ? index + 1 : Number(word);
    // A count of one is "a card in it"; "one or more" and zero are not a graveyard that holds cards in the sense the engine counts.
    if (atLeast < 2) return fail(ctx, pos);
    return {
      ok: true,
      value: { kind: 'graveyardsWithAtLeast', atLeast, span: r.value.span },
      pos: r.pos,
    };
  },
});

export const GRAVEYARDS_WITH_AMOUNT_RULES = [AMOUNT_FOR_EACH_GRAVEYARD_WITH_CARDS];
