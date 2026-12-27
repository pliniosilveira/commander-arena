/**
 * `replacement.enters-with-counters-unless-cast-from-hand`: "~ enters with three +1/+1 counters on it if you didn't cast it from your hand." (Epochrasite; CR 614.1c, 601.2a, 122.6;
 * ruling 2007-05-01: cast from another zone or put onto the battlefield by an effect, it gets the counters). The clause of `replacement.enters-with-counters` with the flag
 * `notCastFromHand`: the engine's `entersWithCounters` with `unlessCastFromHand`. A whole number of counters of a kind. Not read: X or "for each", "if you cast it", another zone,
 * a missing period, anything after it.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrCounterSpec } from '../../ir/types';
import { positiveCount } from '../amount/index';
import { flag } from '../effect/dragons';
import { defineRule, spanned } from '../registry';
import { ENTERS, replacement } from './shared';

const ID = 'replacement.enters-with-counters-unless-cast-from-hand';

export const REPLACEMENT_ENTERS_WITH_COUNTERS_UNLESS_CAST_FROM_HAND = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['~'],
  cites: ['CR 614.1c (Replacement Effects)', 'CR 601.2a (Casting Spells)', 'CR 122.6 (Counters)'],
  examples: [
    "~ enters with three +1/+1 counters on it if you didn't cast it from your hand.",
    '~ enters the battlefield with three +1/+1 counters on it if you didn’t cast it from your hand.',
  ],
  rejects: [
    "~ enters with three +1/+1 counters on it if you didn't cast it from your hand",
    '~ enters with three +1/+1 counters on it if you cast it from your hand.',
    "~ enters with X +1/+1 counters on it if you didn't cast it from your hand.",
    "~ enters with three +1/+1 counters on it if you didn't cast it from your graveyard.",
    "~ enters with three +1/+1 counters on it if you didn't cast it from your hand. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      ENTERS,
      literal(' with '),
      spanned(positiveCount),
      literal(' '),
      spanned(pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i)),
      pattern(/ counters? on it if you didn['’]t cast it from your hand\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , count, , kind] = r.value;
    const span = { start: pos, end: r.pos };
    const counter: IrCounterSpec = {
      kind: 'counterSpec',
      name: kind.value[0].toLowerCase(),
      span: kind.span,
      rule: ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersWithCounters',
      args: {
        count: { kind: 'number', value: count.value, span: count.span },
        counter,
        notCastFromHand: flag(ID, true, span),
      },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: r.pos };
  },
});

const IF_ID = 'replacement.enters-with-counters-if-cast-from-hand';

/**
 * `replacement.enters-with-counters-if-cast-from-hand`: "~ enters with an indestructible counter on it if you cast it from your hand." (the Myojin; CR 614.1c, 601.2a, 122.6): the
 * clause of `replacement.enters-with-counters` with the flag `castFromHand`, the engine's `entersWithCounters` with `onlyIfCastFromHand`: a permanent put onto the battlefield any other
 * way gets none. A whole number of counters of a kind ("a" and "an" are one). Not read: X or "for each", "didn't cast" (the rule above), another zone, a missing period, anything after it.
 */
export const REPLACEMENT_ENTERS_WITH_COUNTERS_IF_CAST_FROM_HAND = defineRule<IrAbility>({
  id: IF_ID,
  family: 'replacement',
  leading: ['~'],
  cites: ['CR 614.1c (Replacement Effects)', 'CR 601.2a (Casting Spells)', 'CR 122.6 (Counters)'],
  examples: [
    '~ enters with an indestructible counter on it if you cast it from your hand.',
    '~ enters with a divinity counter on it if you cast it from your hand.',
    '~ enters with two -1/-1 counters on it if you cast it from your hand.',
    '~ enters the battlefield with a divinity counter on it if you cast it from your hand.',
  ],
  rejects: [
    '~ enters with a divinity counter on it if you cast it from your hand',
    "~ enters with a divinity counter on it if you didn't cast it from your hand.",
    '~ enters with X divinity counters on it if you cast it from your hand.',
    '~ enters with a divinity counter on it if you cast it from your graveyard.',
    '~ enters with a divinity counter on it if you cast it.',
    '~ enters with a divinity counter on it if you cast it from your hand. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      ENTERS,
      literal(' with '),
      spanned(positiveCount),
      literal(' '),
      spanned(pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i)),
      pattern(/ counters? on it if you cast it from your hand\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , count, , kind] = r.value;
    const span = { start: pos, end: r.pos };
    const counter: IrCounterSpec = {
      kind: 'counterSpec',
      name: kind.value[0].toLowerCase(),
      span: kind.span,
      rule: IF_ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersWithCounters',
      args: {
        count: { kind: 'number', value: count.value, span: count.span },
        counter,
        castFromHand: flag(IF_ID, true, span),
      },
      optional: false,
      span,
      rule: IF_ID,
    };
    return { ok: true, value: replacement(IF_ID, span, event), pos: r.pos };
  },
});

export const UNLESS_CAST_FROM_HAND_REPLACEMENT_RULES = [
  REPLACEMENT_ENTERS_WITH_COUNTERS_UNLESS_CAST_FROM_HAND,
  REPLACEMENT_ENTERS_WITH_COUNTERS_IF_CAST_FROM_HAND,
];
