/**
 * Amount of whole groups of objects (Dark Matter Manipulator): "for every seven cards in your graveyard". The engine's static `times` with `per` (CR 107.1a, 613.4c, 611.3a).
 */
import { fail, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { counted } from './count';
import { NUMBER_WORDS } from './number-words';

const HEAD = pattern(new RegExp(`for every (\\d+|${NUMBER_WORDS.join('|')}) (?=\\p{L})`, 'iu'));

/**
 * `amount.for-every-n`: "for every seven cards in your graveyard" (CR 107.1a, 611.3a): the objects the plural noun counts, taken in whole groups of that many (the rest dropped),
 * counted as the amount is read (a static ability reads it continuously). Read only by a static ability's "gets +N/+N for every" (`static.pt-count`). Not read: a group of one
 * ("for every card"), a singular noun, a noun that names no zone or controller.
 */
export const AMOUNT_FOR_EVERY_N = defineRule<IrAmount>({
  id: 'amount.for-every-n',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 107.1a (Numbers and Symbols)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'for every seven cards in your graveyard',
    'for every two creatures you control',
    'for every 3 artifacts you control',
  ],
  rejects: [
    'for every card in your graveyard',
    'for every one cards in your graveyard',
    'for every seven card in your graveyard',
    'for each seven cards in your graveyard',
    'for every seven cards',
  ],
  parse: (ctx, pos) => {
    const r = spanned((c, p) => {
      const head = HEAD(c, p);
      if (!head.ok) return head;
      const of = counted('amount.for-every-n', true)(c, head.pos);
      if (!of.ok) return of;
      return { ok: true, value: { word: head.value[1] ?? '', of: of.value }, pos: of.pos };
    })(ctx, pos);
    if (!r.ok) return r;
    const word = r.value.value.word.toLowerCase();
    const index = (NUMBER_WORDS as readonly string[]).indexOf(word);
    const per = index >= 0 ? index + 1 : Number(word);
    // A group of one is "for each"; zero is no group.
    if (!Number.isSafeInteger(per) || per < 2) return fail(ctx, pos);
    const span = r.value.span;
    return {
      ok: true,
      value: { kind: 'perEvery', per, of: { kind: 'countOf', of: r.value.value.of, span }, span },
      pos: r.pos,
    };
  },
});

export const PER_EVERY_AMOUNT_RULES = [AMOUNT_FOR_EVERY_N];
