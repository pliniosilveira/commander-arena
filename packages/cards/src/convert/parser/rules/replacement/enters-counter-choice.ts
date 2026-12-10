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

export const ENTERS_COUNTER_CHOICE_REPLACEMENT_RULES = [REPLACEMENT_ENTERS_WITH_COUNTER_CHOICE].map(
  quietly,
);
