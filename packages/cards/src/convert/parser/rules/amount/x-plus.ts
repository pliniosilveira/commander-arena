/**
 * Amount rule of Let the Galaxy Burn: "X plus 2" (CR 107.3a, 107.1): the X announced for the spell and a whole number of one or more added to it, the engine's `sum` of `x` and that
 * number. Read only where a rule asks for it by id (a damage amount), so no other verb changes.
 */
import { map, pattern, satisfy } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';

const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** The number a word or digits name, 0 when it is neither. */
function addendOf(word: string | undefined): number {
  const w = (word ?? '').toLowerCase();
  return /^\d+$/u.test(w) ? Number(w) : WORDS.indexOf(w) + 1;
}

export const AMOUNT_X_PLUS = defineRule<IrAmount>({
  id: 'amount.x-plus',
  family: 'amount',
  leading: ['x'],
  cites: ['CR 107.3a (Numbers and Symbols)', 'CR 107.1 (Numbers and Symbols)'],
  examples: ['X plus 2', 'X plus 1', 'X plus three'],
  rejects: [
    'X plus',
    'X plus 0',
    'X plus X',
    'X plus Y',
    'plus 2',
    'X plus twenty',
    'X minus 2',
    'x plus 2',
  ],
  parse: map(
    satisfy(
      spanned(pattern(new RegExp(`X plus (\\d+|${WORDS.join('|')})(?![\\p{L}\\p{N}])`, 'u'))),
      ({ value }) => addendOf(value[1]) >= 1,
    ),
    ({ value, span }): IrAmount => ({
      kind: 'sum',
      of: [
        { kind: 'x', span: { start: span.start, end: span.start + 1 } },
        {
          kind: 'number',
          value: addendOf(value[1]),
          span: { start: span.end - (value[1] ?? '').length, end: span.end },
        },
      ],
      span,
    }),
  ),
});

export const X_PLUS_AMOUNT_RULES = [AMOUNT_X_PLUS];
