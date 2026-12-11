/**
 * Amount rule of the Judith deck, damage group (Crackle with Power): "five times X" (CR 107.3a, 107.1): a whole number of two or more times the X announced for the spell, the engine's
 * `multiple` of `x`. Read only where a rule asks for it by id (a damage amount), so no other verb changes.
 */
import { map, pattern, satisfy } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { NUMBER_LEADING, NUMBER_WORDS } from './number-words';

const WORDS = NUMBER_WORDS.join('|');

/** The number a word or digits name, 0 when it is neither. */
function factorOf(word: string | undefined): number {
  const w = (word ?? '').toLowerCase();
  return /^\d+$/u.test(w) ? Number(w) : (NUMBER_WORDS as readonly string[]).indexOf(w) + 1;
}

export const AMOUNT_TIMES_X = defineRule<IrAmount>({
  id: 'amount.times-x',
  family: 'amount',
  leading: NUMBER_LEADING,
  cites: ['CR 107.3a (Numbers and Symbols)', 'CR 107.1 (Numbers and Symbols)'],
  examples: ['five times X', 'three times X', '3 times X', 'Five times X'],
  rejects: [
    'times X',
    'five times',
    'five times Y',
    'five times Xs',
    'one times X',
    'zero times X',
    '0 times X',
    'five X',
    'twice X',
    'X',
  ],
  parse: map(
    satisfy(
      spanned(pattern(new RegExp(`(\\d+|${WORDS}) times X(?![\\p{L}\\p{N}])`, 'iu'))),
      ({ value }) => factorOf(value[1]) >= 2,
    ),
    ({ value, span }): IrAmount => ({
      kind: 'multiple',
      factor: factorOf(value[1]),
      of: { kind: 'x', span: { start: span.end - 1, end: span.end } },
      span,
    }),
  ),
});

export const TIMES_X_AMOUNT_RULES = [AMOUNT_TIMES_X];
