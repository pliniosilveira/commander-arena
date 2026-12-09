/**
 * Effect rule of Jared Carthalion: "For each of them, put a number of +1/+1 counters on it equal to the number of colors it is." (CR 105.2, 122.6, 608.2c).
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrCounterSpec, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.for-each-of-them-put-counters-colors';

/**
 * `effect.for-each-of-them-put-counters-colors`: "for each of them, put a number of +1/+1 counters on it equal to the number of colors it is" (Jared Carthalion; CR 105.2: how many of the
 * five colors an object has, a color counted once and colorless none; CR 122.6, 608.2c): each of the several objects the sentence before named gets as many +1/+1 counters as it has colors,
 * its own count. The engine's `addCounters` with `perObject` and the amount `colorsOf` of that object. Not read: another kind of counter, another count ("the number of colors among"), "it" of
 * something else, no "for each of them", another verb after it.
 */
export const EFFECT_FOR_EACH_OF_THEM_PUT_COUNTERS_COLORS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: ['CR 105.2 (Colors)', 'CR 122.6 (Counters)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each of them, put a number of +1/+1 counters on it equal to the number of colors it is',
    'For each of them, put a number of +1/+1 counters on it equal to the number of colors it is',
  ],
  rejects: [
    'for each of them, put a number of +1/+1 counters on it equal to the number of colors it has',
    'for each of them, put a number of +1/+1 counters on it equal to the number of colors among them',
    'for each of them, put a number of -1/-1 counters on it equal to the number of colors it is',
    'for each of them, put a number of charge counters on it equal to the number of colors it is',
    'for each of them, put a +1/+1 counter on it equal to the number of colors it is',
    'for each of them, put a number of +1/+1 counters on it equal to the number of colors it is and draw a card',
    'for each of those, put a number of +1/+1 counters on it equal to the number of colors it is',
    'put a number of +1/+1 counters on it equal to the number of colors it is',
    'for each of them, put a number of +1/+1 counters on that creature equal to the number of colors it is',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('for ')),
      family<IrNoun>('noun', { only: ['noun.each-of-them'] }),
      pattern(/, put a number of /iu),
      map(
        spanned(pattern(/\+1\/\+1/u)),
        ({ value, span }): IrCounterSpec => ({
          kind: 'counterSpec',
          name: value[0].toLowerCase(),
          span,
          rule: ID,
        }),
      ),
      pattern(/ counters on it equal to the number of colors it is(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [head, objects, , counter] = r.value;
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'addCountersPerColor',
          { objects, counter },
          { start: head.span.start, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/** Quiet: a line these rules do not read stops where it always did. */
export const COLOR_COUNTERS_EFFECT_RULES = [quietly(EFFECT_FOR_EACH_OF_THEM_PUT_COUNTERS_COLORS)];
