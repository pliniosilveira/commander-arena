/**
 * Conditions of Happily Ever After (issue 140, 20 Ways to Win): the colors among the permanents a player controls, a life total against the starting life total, and three
 * conditions in a list ("A, B, and C"). Each is read after the "if" of an intervening "if" (CR 603.4: checked as the ability triggers and again as it resolves, whole).
 */
import { fail, literal, map, pattern, quiet, sequence } from '../../combinators';
import type { IrAmount, IrCondition, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, family, spanned } from '../registry';
import { JOINABLE } from './quandrix-g';

/**
 * `condition.colors-among`: "there are five colors among permanents you control" (CR 105.2: the five colors are white, blue, black, red and green; colorless is no color): the
 * colors the permanents have between them, each once, compared with a number. The engine's `amountIs` of a `colorsAmong`, worked out when the condition is read. Not read: no
 * number ("there are colors among"), "five or more" (no card says it; there are only five colors), another controller, "colours", cards in a zone, a count of 0 or 6.
 */
export const CONDITION_COLORS_AMONG = defineRule<IrCondition>({
  id: 'condition.colors-among',
  family: 'condition',
  leading: ['there'],
  cites: ['CR 105.2 (Colors)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'there are five colors among permanents you control',
    'there are 5 colors among permanents you control',
    'there are four colors among permanents you control',
  ],
  rejects: [
    'there are five colors among permanents you control.',
    'there are colors among permanents you control',
    'there are five or more colors among permanents you control',
    'there are six colors among permanents you control',
    'there are zero colors among permanents you control',
    'there are five colors among permanents',
    'there are five colors among permanents your opponents control',
    'there are five colors among cards in your graveyard',
    'there are five colours among permanents you control',
    'there is five colors among permanents you control',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('there are '),
      quantity,
      literal(' colors among '),
      family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, value, , of] = r.value;
    if (value < 1 || value > 5 || of.filter.controller !== 'you' || of.other) return fail(ctx, pos);
    const amount: IrAmount = { kind: 'colorsAmong', of, span: of.span };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'equal', value } },
        span: { start: pos, end: r.pos },
        rule: 'condition.colors-among',
      },
      pos: r.pos,
    };
  },
});

const LIFE_VS_STARTING: readonly [string, 'atLeast' | 'atMost', number][] = [
  ['greater than or equal to', 'atLeast', 0],
  ['less than or equal to', 'atMost', 0],
  ['less than', 'atMost', -1],
];

/**
 * `condition.life-total-starting`: "your life total is greater than or equal to your starting life total", "... is less than your starting life total" (CR 119.1: a life total;
 * CR 903.7: each player starts the game with 40 life in Commander, the engine reads the starting life total of the game): the engine's `lifeTotal` with `aboveStarting`, the
 * difference from the starting life total against 0 ("less than" is at most -1; "greater than" is `condition.life-above-starting`). Not read: another player's life total, "equal to"
 * alone, "more than" (`condition.life-total` has the "life more than" form), "your life total is greater than or equal to 40", "your starting life total is ...".
 */
export const CONDITION_LIFE_TOTAL_STARTING = defineRule<IrCondition>({
  id: 'condition.life-total-starting',
  family: 'condition',
  leading: ['your'],
  cites: ['CR 119.1 (Life)', 'CR 903.7 (Commander)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'your life total is greater than or equal to your starting life total',
    'your life total is less than or equal to your starting life total',
    'your life total is less than your starting life total',
  ],
  rejects: [
    'your life total is greater than your starting life total',
    'your life total is greater than or equal to your starting life total.',
    'your life total is equal to your starting life total',
    'your life total is greater than or equal to 40',
    "an opponent's life total is greater than or equal to your starting life total",
    'your life total is greater than or equal to their starting life total',
    'your life total is greater than or equal to your life total',
    'your life total is more than your starting life total',
    'your starting life total is greater than or equal to your life total',
  ],
  parse: (ctx, pos) => {
    for (const [words, cmp, value] of LIFE_VS_STARTING) {
      const r = spanned(
        pattern(
          new RegExp(
            `your life total is ${words} your starting life total(?![\\p{L}\\p{N}])`,
            'iu',
          ),
        ),
      )(ctx, pos);
      if (!r.ok) continue;
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'lifeTotal', compare: { cmp, value }, aboveStarting: true },
          span: { start: pos, end: r.pos },
          rule: 'condition.life-total-starting',
        },
        pos: r.pos,
      };
    }
    return fail(ctx, pos);
  },
});

const AND_LIST_ID = 'condition.and-list';

/**
 * `condition.and-list`: three conditions in a list, "A, B, and C" (Happily Ever After: "there are five colors among permanents you control, there are six or more card types among
 * permanents you control and/or cards in your graveyard, and your life total is greater than or equal to your starting life total"): all three must hold. The engine's `and`, with
 * the same conditions `condition.and` joins (`JOINABLE`). Not read: two conditions, four, "or" in place of "and", a list with no "and" before the last, a condition that is not
 * joinable ("and ~ has a counter on it").
 */
export const CONDITION_AND_LIST = defineRule<IrCondition>({
  id: AND_LIST_ID,
  family: 'condition',
  leading: [],
  cites: ['CR 603.4 (Handling Triggered Abilities)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'there are five colors among permanents you control, you control a prime number of lands, and your life total is greater than or equal to your starting life total',
    'there are four or more card types among cards in your graveyard, there are five colors among permanents you control, and you control a prime number of lands',
  ],
  rejects: [
    'there are five colors among permanents you control, you control a prime number of lands',
    'there are five colors among permanents you control, you control a prime number of lands, or your life total is greater than or equal to your starting life total',
    'there are five colors among permanents you control, you control a prime number of lands and your life total is greater than or equal to your starting life total',
    'there are five colors among permanents you control, you control a prime number of lands, and draw a card',
    'you control a prime number of lands, you control a prime number of lands, you control a prime number of lands, and you control a prime number of lands',
  ],
  parse: (ctx, pos) => {
    const term = family<IrCondition>('condition', { only: JOINABLE });
    // Quiet: a list that is not read leaves the diagnostics of the single condition as they were.
    const r = quiet(
      map(
        sequence(term, literal(', '), term, literal(', and '), term),
        ([first, , second, , third]) => [first, second, third],
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'and', terms: r.value },
        span: { start: pos, end: r.pos },
        rule: AND_LIST_ID,
      },
      pos: r.pos,
    };
  },
});

export const HAPPILY_EVER_AFTER_CONDITION_RULES = [
  CONDITION_AND_LIST,
  CONDITION_COLORS_AMONG,
  CONDITION_LIFE_TOTAL_STARTING,
];
