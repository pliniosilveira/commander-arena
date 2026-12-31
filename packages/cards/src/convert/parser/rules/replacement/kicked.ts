/**
 * The replacement of a kicked permanent (CR 702.33d, 614.1c): "If ~ was kicked, it enters with two
 * +1/+1 counters on it." It is a replacement effect of the permanent itself, so the segmenter hands
 * the whole statement over, period included. The lowering makes it the engine's `entersWithCounters` with `onlyIfKicked`
 * (the counters are there as the permanent enters, which a triggered ability could not do).
 */
import { choice, fail, literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrCondition, IrCounterSpec } from '../../ir/types';
import { positiveCount } from '../amount/index';
import { defineRule, family, spanned } from '../registry';
import { countersTail, ENTERS, replacement } from './shared';

const IT_ENTERS = choice(literal('it enters the battlefield'), literal('it enters'), ENTERS);

/**
 * `replacement.enters-with-counters-kicked`: "If ~ was kicked, it enters with two +1/+1 counters
 * on it." The clause is the unconditional `entersWithCounters` one with the kicked condition on
 * it: it applies when the condition is true.
 */
export const REPLACEMENT_ENTERS_WITH_COUNTERS_KICKED = defineRule<IrAbility>({
  id: 'replacement.enters-with-counters-kicked',
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 702.33d (Kicker)', 'CR 614.1c (Replacement Effects)', 'CR 122.6 (Counters)'],
  examples: [
    'If ~ was kicked, it enters with two +1/+1 counters on it.',
    'If ~ was kicked, ~ enters with a +1/+1 counter on it.',
    'If ~ was kicked, it enters the battlefield with three charge counters on it.',
    'If ~ was kicked, it enters with a +1/+1 counter on it for each nonbasic land your opponents control.',
  ],
  rejects: [
    '~ enters with two +1/+1 counters on it.',
    'If ~ was kicked, it enters with X +1/+1 counters on it.',
    'If ~ was kicked, it enters tapped.',
    'If ~ was kicked, it enters with two +1/+1 counters on it',
    'If you control a Dragon, it enters with two +1/+1 counters on it.',
    'If ~ was kicked, draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-with-counters-kicked';
    const r = sequence(
      literal('if '),
      spanned(family<IrCondition>('condition', { only: ['condition.kicked'] })),
      literal(', '),
      IT_ENTERS,
      // Myriad Construct (CR 614.12): the count may be counted as it enters, "a +1/+1 counter on it for each nonbasic land your opponents control".
      countersTail(id, false, 'forEach'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, condition, , , { count, counter }] = r.value;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersWithCounters',
      args: { count, counter },
      optional: false,
      condition: condition.value,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

const COUNTER_NAME = /[+-]\d+\/[+-]\d+|[a-z]+/iu;

/**
 * The conditions read after the counters ("~ enters with ... on it if you've cast two or more spells this turn."): what the controller has done or controls. Not the zone the
 * spell was cast from ("if you didn't cast it from your hand", `replacement.enters-with-counters-unless-cast-from-hand`).
 */
const TRAILING_CONDITIONS = [
  'condition.spells-cast-this-turn',
  'condition.control-a',
  'condition.control-at-least',
  // Nine-Lives Familiar (CR 601.2a, 603.4): "enters with eight revival counters on it if you cast it".
  'condition.was-cast',
  // Raid (CR 508.1): "~ enters with a +1/+1 counter on it if you attacked this turn".
  'condition.attacked-with-creatures',
  // Revolt (CR 207.2c, 614.12): "~ enters with a +1/+1 counter on it if a permanent left the battlefield under your control this turn".
  'condition.permanent-left-under-control',
  // Morbid (CR 700.4, 614.12): "~ enters with two +1/+1 counters on it if a creature died this turn".
  'condition.creature-died-this-turn',
] as const;

/**
 * `replacement.enters-with-counters-if`: "If you control five or more untapped lands, ~ enters with two +1/+1 counters and a lifelink counter on it." (Dust Animus; CR 614.1c,
 * 614.12, 122.1b): the counters are put on the permanent only if the condition holds as it enters, read without it on the battlefield. A fixed number of one kind of counter,
 * and maybe one counter of a second kind ("and a lifelink counter"). Since Effortless Master (Narset deck) the condition may follow the counters: "~ enters with two +1/+1
 * counters on it if you've cast two or more spells this turn." The engine's `entersWithCounters` with `onlyIf`, once per kind. Not read: the kicked condition (the rule
 * above), "it enters", a count read as it enters, a third kind, another place than "on it", more after the sentence.
 */
export const REPLACEMENT_ENTERS_WITH_COUNTERS_IF = defineRule<IrAbility>({
  id: 'replacement.enters-with-counters-if',
  family: 'replacement',
  leading: ['if', '~'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 122.1b (Counters)',
  ],
  examples: [
    'If you control five or more untapped lands, ~ enters with two +1/+1 counters and a lifelink counter on it.',
    'If you control five or more untapped lands, ~ enters with two +1/+1 counters on it.',
    'If you control a Dragon, ~ enters the battlefield with a +1/+1 counter on it.',
    // Effortless Master (CR 614.12, 601.2i): the condition after the counters, read as the permanent enters (its own spell already counted).
    "~ enters with two +1/+1 counters on it if you've cast two or more spells this turn.",
    '~ enters with a +1/+1 counter on it if you control a Dragon.',
    // Nine-Lives Familiar (CR 614.1c): only a permanent spell that was cast.
    '~ enters with eight revival counters on it if you cast it.',
    // Raid (CR 508.1): a creature that attacked this turn.
    '~ enters with a +1/+1 counter on it if you attacked this turn.',
    // Revolt (CR 207.2c): a permanent that left the battlefield under your control.
    '~ enters with a +1/+1 counter on it if a permanent left the battlefield under your control this turn.',
    // Morbid (CR 700.4): a creature that died this turn.
    '~ enters with two +1/+1 counters on it if a creature died this turn.',
  ],
  rejects: [
    'If ~ was kicked, ~ enters with a +1/+1 counter on it.',
    'If you control a Dragon, it enters with two +1/+1 counters on it.',
    'If you control a Dragon, ~ enters with X +1/+1 counters on it.',
    'If you control a Dragon, ~ enters with two +1/+1 counters on it',
    'If you control a Dragon, ~ enters with two +1/+1 counters, a flying counter, and a lifelink counter on it.',
    'If you control a Dragon, ~ enters with two +1/+1 counters on it and you gain 2 life.',
    'If you control a Dragon, ~ enters with a +1/+1 counter on it for each Dragon you control.',
    "~ enters with two +1/+1 counters on it if you've cast two or more spells this turn",
    '~ enters with two +1/+1 counters on it.',
    '~ enters with X +1/+1 counters on it if you control a Dragon.',
    'If you control a Dragon, ~ enters with two +1/+1 counters on it if you control a Dragon.',
    "~ enters with three +1/+1 counters on it if you didn't cast it from your hand.",
    '~ enters with two +1/+1 counters on it if ~ was kicked.',
    '~ enters with a +1/+1 counter on it if you attacked this combat.',
    '~ enters with a +1/+1 counter on it if a permanent left the battlefield this turn.',
    '~ enters with two +1/+1 counters on it if a creature card died this turn.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-with-counters-if';
    const counters = sequence(
      ENTERS,
      literal(' with '),
      spanned(positiveCount),
      literal(' '),
      spanned(pattern(COUNTER_NAME)),
      pattern(/ counters?/iu),
      optional(
        sequence(pattern(/ and an? /iu), spanned(pattern(COUNTER_NAME)), literal(' counter')),
        null,
      ),
      literal(' on it'),
    );
    // "If <condition>, ~ enters with ..." (Dust Animus), or the condition after the counters (Effortless Master): "~ enters with ... on it if <condition>."
    const r = choice(
      map(
        sequence(
          literal('if '),
          spanned(family<IrCondition>('condition')),
          literal(', '),
          counters,
          literal('.'),
        ),
        ([, condition, , parts]) => ({ condition, parts }),
      ),
      map(
        sequence(
          counters,
          literal(' if '),
          spanned(family<IrCondition>('condition', { only: TRAILING_CONDITIONS })),
          literal('.'),
        ),
        ([parts, , condition]) => ({ condition, parts }),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { condition } = r.value;
    const [, , count, , kind, , also] = r.value.parts;
    // "If ~ was kicked, ..." is the kicked rule's (`onlyIfKicked`).
    if (condition.value.test.kind === 'kicked') return fail(ctx, pos);
    const name = kind.value[0].toLowerCase();
    const second = also === null ? null : also[1].value[0].toLowerCase();
    if (second === name) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const counter: IrCounterSpec = { kind: 'counterSpec', name, span: kind.span, rule: id };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersWithCounters',
      args: {
        count: { kind: 'number', value: count.value, span: count.span },
        counter,
        ...(also === null || second === null
          ? {}
          : {
              alsoCounter: {
                kind: 'counterSpec',
                name: second,
                span: also[1].span,
                rule: id,
              } satisfies IrCounterSpec,
            }),
      },
      optional: false,
      condition: condition.value,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const KICKED_REPLACEMENT_RULES = [
  REPLACEMENT_ENTERS_WITH_COUNTERS_KICKED,
  REPLACEMENT_ENTERS_WITH_COUNTERS_IF,
];
