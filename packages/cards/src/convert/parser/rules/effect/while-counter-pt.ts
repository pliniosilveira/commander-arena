/**
 * Effect rule of the Bedecked Brokers deck (issue 171, group 3; Aven Mimeomancer): "that creature has base power and toughness 3/1 and has flying for as long as it has a feather
 * counter on it". The lowering is in `lower/while-counter-pt.ts`.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrBasePt, IrNameArg, IrNoun } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.has-base-pt-and-keyword-while-counter';

/**
 * `effect.has-base-pt-and-keyword-while-counter`: "that creature has base power and toughness 3/1 and has flying for as long as it has a feather counter on it" (Aven Mimeomancer; CR
 * 611.2b, 122.1, 613.4b, 613.1f): the creature an earlier instruction named has the base power and toughness and the keywords as long as it has a counter of the kind, and not after it
 * loses the last one (the effect ends for good). The engine's `setPt` and `grantKeyword` with `whileHasCounter`. Not read: another subject than "that creature", a counter of no kind,
 * no keyword, a power and toughness that is not two numbers, "until end of turn", the words without the duration.
 */
export const EFFECT_HAS_BASE_PT_AND_KEYWORD_WHILE_COUNTER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 611.2b (Continuous Effects)',
    'CR 122.1 (Counters)',
    'CR 613.4b (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'that creature has base power and toughness 3/1 and has flying for as long as it has a feather counter on it',
    'that creature has base power and toughness 1/1 and has flying and first strike for as long as it has a bug counter on it',
  ],
  rejects: [
    'that creature has base power and toughness 3/1 and has flying',
    'that creature has base power and toughness 3/1 and has flying for as long as it has a counter on it',
    'that creature has base power and toughness 3/1 and has flying until end of turn',
    'that creature has base power and toughness 3/1 for as long as it has a feather counter on it',
    'that creature has base power and toughness 3/1 and has flying for as long as that creature has a feather counter on it',
    'that creature has base power and toughness X/1 and has flying for as long as it has a feather counter on it',
    'target creature has base power and toughness 3/1 and has flying for as long as it has a feather counter on it',
    'that creature has base power and toughness 3/1 and has for as long as it has a feather counter on it',
    'that creatures have base power and toughness 3/1 and have flying for as long as it has a feather counter on it',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
      pattern(/ has base power and toughness (\d+)\/(\d+)(?![\p{L}\p{N}/]) and has /iu),
      spanned(KEYWORD_WORDS),
      pattern(/ for as long as it has an? ([a-z]+) counter on it(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, pt, keywords, counter] = r.value;
    // The noun rule reads "that" with any object word: the subject must be "that creature".
    if (!/^that creature$/iu.test(ctx.text.slice(pos, subject.span.end))) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const basePt: IrBasePt = {
      kind: 'basePt',
      power: Number(pt[1]),
      toughness: Number(pt[2]),
      span,
      rule: ID,
    };
    const named: IrNameArg = {
      kind: 'name',
      name: (counter[1] ?? '').toLowerCase(),
      span,
      rule: ID,
    };
    // The base power and toughness, then one grant for each keyword, all of one counter.
    const clauses = [
      {
        ...makeClause(ID, 'setPtWhileCounter', { objects: subject, basePt, counter: named }, span),
        connector: 'and' as const,
      },
      ...keywords.value.map((name, i) => ({
        ...makeClause(
          ID,
          'grantKeywordWhileCounter',
          {
            objects: subject,
            keyword: { kind: 'keywordName' as const, name, span: keywords.span, rule: ID },
            counter: named,
          },
          span,
        ),
        ...(i < keywords.value.length - 1 ? { connector: 'and' as const } : {}),
      })),
    ];
    return { ok: true, value: clauses, pos: r.pos };
  },
});

export const WHILE_COUNTER_PT_RULES = [EFFECT_HAS_BASE_PT_AND_KEYWORD_WHILE_COUNTER];
