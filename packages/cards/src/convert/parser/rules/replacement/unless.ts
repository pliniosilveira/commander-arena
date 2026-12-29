/**
 * Replacement rules for lands that enter tapped on a condition (CR 614.1c, 614.12): "~ enters
 * tapped unless <condition>." and the shock land's "As ~ enters, you may pay 2 life. If you don't,
 * it enters tapped." Both are replacement effects of the permanent itself, not triggered abilities
 * (CR 603.6d).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAbility, IrAmount, IrClause, IrCondition } from '../../ir/types';
import { positiveCount, quantity } from '../amount/index';
import { defineRule, family, spanned } from '../registry';
import { ENTERS, replacement } from './shared';

/**
 * `replacement.enters-tapped-unless`: "~ enters tapped unless you control two or more basic
 * lands." The condition is read by the condition family. The clause says when the permanent
 * enters tapped, which is when the condition is false: `condition` is `not(<condition>)`.
 */
export const REPLACEMENT_ENTERS_TAPPED_UNLESS = defineRule<IrAbility>({
  id: 'replacement.enters-tapped-unless',
  family: 'replacement',
  leading: ['~'],
  cites: ['CR 614.1c (Replacement Effects)', 'CR 614.12 (Replacement Effects)', 'CR 603.6d'],
  examples: [
    '~ enters tapped unless you control two or more basic lands.',
    '~ enters tapped unless you control two or more other lands.',
    '~ enters tapped unless you have two or more opponents.',
    '~ enters tapped unless you control an Island or a Mountain.',
    '~ enters the battlefield tapped unless you control a Forest.',
    '~ enters tapped unless you control two or fewer other lands.',
    '~ enters tapped unless you control a Dragon.',
  ],
  rejects: [
    '~ enters tapped.',
    '~ enters tapped unless you control two or more basic lands',
    '~ enters tapped unless an opponent controls two lands.',
    '~ enters tapped unless you control two or more basic lands and you have two or more opponents.',
    '~ enters untapped unless you control two or more basic lands.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      ENTERS,
      literal(' tapped unless '),
      spanned(family<IrCondition>('condition')),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , unless] = r.value;
    const id = 'replacement.enters-tapped-unless';
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersTapped',
      args: {},
      optional: false,
      condition: {
        kind: 'condition',
        test: { kind: 'not', term: unless.value },
        span: unless.span,
        rule: id,
      },
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.enters-tapped-unless-pays`: "As ~ enters, you may pay 2 life. If you don't, it
 * enters tapped." (a shock land; CR 614.1c "As [this permanent] enters", 119.4 paying life). The
 * amount is a whole number of at least one; a payment in mana or any other "if you do" text is
 * not read.
 */
export const REPLACEMENT_ENTERS_TAPPED_UNLESS_PAYS = defineRule<IrAbility>({
  id: 'replacement.enters-tapped-unless-pays',
  family: 'replacement',
  // "Then you may pay ..." is the second effect of Multiversal Passage's line, after "choose a basic land type": no line of its own starts so.
  leading: ['as', 'then'],
  cites: ['CR 614.1c (Replacement Effects)', 'CR 614.12 (Replacement Effects)', 'CR 119.4 (Life)'],
  examples: [
    "As ~ enters, you may pay 2 life. If you don't, it enters tapped.",
    'As ~ enters, you may pay 3 life. If you don’t, it enters tapped.',
    "As ~ enters the battlefield, you may pay 2 life. If you don't, it enters tapped.",
  ],
  rejects: [
    "As ~ enters, you may pay 0 life. If you don't, it enters tapped.",
    "As ~ enters, you may pay {2}. If you don't, it enters tapped.",
    "As ~ enters, you may pay 2 life. If you don't, it enters tapped and you lose 1 life.",
    'As ~ enters, you may pay 2 life.',
    'As ~ enters, choose a creature type.',
    "~ enters, you may pay 2 life. If you don't, it enters tapped.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/(?:as ~ enters(?: the battlefield)?, |then )you may pay /i),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(/ life\. if you don['’]t, it enters tapped\./i),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, life] = r.value;
    const id = 'replacement.enters-tapped-unless-pays';
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = { kind: 'number', value: life.value, span: life.span };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersTappedUnlessPays',
      args: { amount },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.enters-tapped-if`: "If you control two or more other lands, ~ enters tapped." (CR 614.1c, 614.12): the same replacement effect as the
 * "unless" wording with the condition said the other way round, so the clause's condition is the condition as written, not its negation.
 */
export const REPLACEMENT_ENTERS_TAPPED_IF = defineRule<IrAbility>({
  id: 'replacement.enters-tapped-if',
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 614.1c (Replacement Effects)', 'CR 614.12 (Replacement Effects)', 'CR 603.6d'],
  examples: [
    'If you control two or more other lands, ~ enters tapped.',
    'If you control two or more other lands, ~ enters the battlefield tapped.',
    'If you control a Dragon, ~ enters tapped.',
  ],
  rejects: [
    '~ enters tapped.',
    'If you control two or more other lands, ~ enters tapped',
    'If you control two or more other lands, ~ enters untapped.',
    'If you control two or more other lands, ~ enters tapped and you gain 1 life.',
    'If you control a Dragon and you have two or more opponents, ~ enters tapped.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('if '),
      spanned(family<IrCondition>('condition')),
      literal(', '),
      ENTERS,
      literal(' tapped.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, ifTrue] = r.value;
    const id = 'replacement.enters-tapped-if';
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersTapped',
      args: {},
      optional: false,
      condition: { kind: 'condition', test: ifTrue.value.test, span: ifTrue.span, rule: id },
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.may-enter-tapped-for-rad`: "You may have ~ enter tapped. If you do, you get two rad counters." (Mariposa Military Base; CR 614.1d "As [this permanent] enters",
 * 122.1i rad counters). An optional enters-tapped replacement with a consequence for choosing it: the engine's `entersTappedMayGainRad`. The number is a whole number of at
 * least one ("a rad counter" is one). Not read: another consequence, another kind of counter, "if you don't", a condition, a missing period.
 */
export const REPLACEMENT_MAY_ENTER_TAPPED_FOR_RAD = defineRule<IrAbility>({
  id: 'replacement.may-enter-tapped-for-rad',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.1d (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 122.1i (Counters)',
  ],
  examples: [
    'You may have ~ enter tapped. If you do, you get two rad counters.',
    'You may have ~ enter the battlefield tapped. If you do, you get two rad counters.',
    'You may have ~ enter tapped. If you do, you get a rad counter.',
    'You may have ~ enter tapped. If you do, you get three rad counters.',
  ],
  rejects: [
    'You may have ~ enter tapped.',
    'You may have ~ enter tapped. If you do, you get two rad counters',
    'You may have ~ enter tapped. If you do, you get two energy counters.',
    'You may have ~ enter tapped. If you do, you get zero rad counters.',
    'You may have ~ enter tapped. If you do, you gain 2 life.',
    'You may have ~ enter tapped. If you do, you get two rad counters and you gain 2 life.',
    "You may have ~ enter tapped. If you don't, you get two rad counters.",
    'You may have ~ enter untapped. If you do, you get two rad counters.',
    'You have ~ enter tapped. If you do, you get two rad counters.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/you may have ~ enter(?: the battlefield)? tapped\. if you do, you get /i),
      spanned(positiveCount),
      pattern(/ rad counters?\./i),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count] = r.value;
    const id = 'replacement.may-enter-tapped-for-rad';
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersTappedMayGainRad',
      args: { amount },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const UNLESS_RULES = [
  REPLACEMENT_ENTERS_TAPPED_UNLESS,
  REPLACEMENT_ENTERS_TAPPED_IF,
  REPLACEMENT_ENTERS_TAPPED_UNLESS_PAYS,
  REPLACEMENT_MAY_ENTER_TAPPED_FOR_RAD,
];
