/**
 * Replacement rule of Denry Klin, Editor in Chief (issue 171): "~ enters with your choice of a +1/+1, first strike, or vigilance counter on it." (CR 614.1c, 614.12a, 122.6).
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrAbility, IrChoiceArg, IrClause } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { ENTERS, replacement } from './shared';

const ID = 'replacement.enters-with-counter-choice';

/** The name of a kind of counter: "+1/+1", "-1/-1", "first strike", "double strike" or a word. */
const NAME = String.raw`(?:[+-]\d+\/[+-]\d+|first strike|double strike|[a-z]+)`;
const CHOICE = new RegExp(
  ` with your choice of an? (${NAME}(?:, ${NAME})*,? or ${NAME}) counter on it\\.`,
  'iu',
);

/**
 * `replacement.enters-with-counter-choice`: "~ enters with your choice of a +1/+1, first strike, or vigilance counter on it." (Denry Klin; CR 614.1c, 614.12a, 122.6: as the permanent enters, its
 * controller chooses one of the kinds of counter and it enters with one counter of it). The engine's `asEntersChoose` of the kinds, and an `entersWithCounters` of the one chosen. Not read: one
 * kind or no "or", a number of counters other than one, "with a counter" of another place than "on it", a condition, more after the sentence.
 */
export const REPLACEMENT_ENTERS_WITH_COUNTER_CHOICE = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['~'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12a (Replacement Effects)',
    'CR 122.6 (Counters)',
  ],
  examples: [
    '~ enters with your choice of a +1/+1, first strike, or vigilance counter on it.',
    '~ enters the battlefield with your choice of a +1/+1 or flying counter on it.',
  ],
  rejects: [
    '~ enters with your choice of a +1/+1 counter on it.',
    '~ enters with your choice of two +1/+1 or flying counters on it.',
    '~ enters with your choice of a +1/+1, first strike, or vigilance counter on it',
    '~ enters with your choice of a +1/+1, first strike, or vigilance counter on it and draw a card.',
    '~ enters with a +1/+1, first strike, or vigilance counter on it.',
    '~ enters with your choice of a +1/+1, first strike, or vigilance counter on target creature.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(ENTERS, pattern(CHOICE))(ctx, pos);
    if (!r.ok) return r;
    const names = (r.value[1][1] ?? '')
      .split(/,? or |, /iu)
      .map((n) => n.trim().toLowerCase())
      .filter((n) => n !== '');
    if (names.length < 2 || new Set(names).size !== names.length) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const what: IrChoiceArg = {
      kind: 'choiceKind',
      what: 'option',
      options: names,
      span,
      rule: ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersWithCounterChoice',
      args: { what },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: r.pos };
  },
});

const LIST_ID = 'replacement.enters-with-counter-list';
const LIST = new RegExp(` with (?:an? ${NAME} counter, )+and an? ${NAME} counter on it\\.`, 'iu');

/**
 * `replacement.enters-with-counter-list`: "~ enters with a +1/+1 counter, a flying counter, a deathtouch counter, and a shield counter on it." (Agent's Toolkit; CR 614.1c, 122.6): it enters with one
 * counter of each kind listed. The engine's `entersWithCounters` once for each kind. Not read: a number of counters other than "a" or "an", only two kinds (no comma: "a +1/+1 counter and a flying
 * counter"), a kind twice, another place than "on it", a condition, more after the sentence.
 */
export const REPLACEMENT_ENTERS_WITH_COUNTER_LIST = defineRule<IrAbility>({
  id: LIST_ID,
  family: 'replacement',
  leading: ['~'],
  cites: ['CR 614.1c (Replacement Effects)', 'CR 122.6 (Counters)'],
  examples: [
    '~ enters with a +1/+1 counter, a flying counter, a deathtouch counter, and a shield counter on it.',
    '~ enters the battlefield with a +1/+1 counter, a flying counter, and a shield counter on it.',
  ],
  rejects: [
    '~ enters with a +1/+1 counter and a flying counter on it.',
    '~ enters with a +1/+1 counter, a +1/+1 counter, and a shield counter on it.',
    '~ enters with two +1/+1 counters, a flying counter, and a shield counter on it.',
    '~ enters with a +1/+1 counter, a flying counter, and a shield counter on it',
    '~ enters with a +1/+1 counter, a flying counter, and a shield counter on target creature.',
    '~ enters with a +1/+1 counter, a flying counter, and a shield counter on it and draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(ENTERS, pattern(LIST))(ctx, pos);
    if (!r.ok) return r;
    const names = [
      ...(r.value[1][0] ?? '').matchAll(new RegExp(`an? (${NAME}) counter`, 'giu')),
    ].map((m) => (m[1] ?? '').toLowerCase());
    if (names.length < 3 || new Set(names).size !== names.length) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const what: IrChoiceArg = {
      kind: 'choiceKind',
      what: 'option',
      options: names,
      span,
      rule: LIST_ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersWithCounterList',
      args: { what },
      optional: false,
      span,
      rule: LIST_ID,
    };
    return { ok: true, value: replacement(LIST_ID, span, event), pos: r.pos };
  },
});

export const ENTERS_COUNTER_CHOICE_REPLACEMENT_RULES = [
  REPLACEMENT_ENTERS_WITH_COUNTER_CHOICE,
  REPLACEMENT_ENTERS_WITH_COUNTER_LIST,
].map(quietly);
