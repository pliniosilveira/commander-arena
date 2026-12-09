/**
 * Static rule of the Blood Rites deck (issue 135), Radiant Destiny: "Creatures you control of the chosen type get +1/+1. As long as you have the city's blessing, they also have
 * vigilance." (CR 611.3a, 613.4c, 613.1f, 702.131c, 607.2d). A group statement, then a second sentence that gives the same group more while a condition holds.
 */
import { fail, literal, pattern, quiet, sequence } from '../../combinators';
import type { IrCondition, IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';
import { STATIC_CONDITION } from './conditional';
import { predicate } from './grants';

/**
 * `static.group-then-conditional-also`: one group statement, then "As long as C, they also have K." The first sentence is a `static.permanents` statement with no condition; the second
 * gives the same group keywords (each effect a static ability of its own, the ones of the second sentence with the condition: the IR's `effectConditions`, with no condition for the
 * effects of the first). Not read: a first sentence with a condition, "they" without "also", an effect other than a keyword in the second sentence, a condition a static ability does not
 * read.
 */
export const STATIC_GROUP_THEN_CONDITIONAL_ALSO = defineRule<IrStatic>({
  id: 'static.group-then-conditional-also',
  family: 'static',
  leading: [],
  cites: [
    'CR 611.3a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 702.131c (Ascend)',
  ],
  examples: [
    "Creatures you control of the chosen type get +1/+1. As long as you have the city's blessing, they also have vigilance.",
    'Creatures you control get +1/+1. As long as you control three or more artifacts, they also have flying and trample.',
  ],
  rejects: [
    "Creatures you control of the chosen type get +1/+1. As long as you have the city's blessing, they have vigilance.",
    "Creatures you control of the chosen type get +1/+1. As long as you have the city's blessing, they also have vigilance",
    'Creatures you control of the chosen type get +1/+1. They also have vigilance.',
    "Creatures you control of the chosen type get +1/+1. As long as you have the city's blessing, they also get +1/+1.",
    "Creatures you control of the chosen type get +1/+1. As long as you have the city's blessing, they also have flash.",
    "As long as you have the city's blessing, creatures you control get +1/+1. As long as you have the city's blessing, they also have vigilance.",
  ],
  parse: (ctx, pos) => {
    const first = family<IrStatic>('static', { only: ['static.permanents'] })(ctx, pos);
    if (!first.ok) return first;
    const head = sequence(
      literal(' As long as '),
      STATIC_CONDITION,
      literal(', they also'),
    )(ctx, first.pos);
    if (!head.ok) return head;
    const condition: IrCondition = head.value[1];
    const more = predicate('plural')(ctx, head.pos);
    if (!more.ok) return more;
    const end = pattern(/\./)(ctx, more.pos);
    if (!end.ok) return end;
    const base = first.value;
    if (
      base.condition !== undefined ||
      base.also !== undefined ||
      base.effectConditions !== undefined ||
      base.functionsIn !== undefined ||
      more.value.length === 0 ||
      !more.value.every((e) => e.kind === 'grantKeyword')
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: {
        ...base,
        effects: [...base.effects, ...more.value],
        effectConditions: [...base.effects.map(() => null), ...more.value.map(() => condition)],
        span: { start: pos, end: end.pos },
        rule: 'static.group-then-conditional-also',
      },
      pos: end.pos,
    };
  },
});

/**
 * `static.group-also-conditional-suffix`: "Creatures you control also get +1/+0 and have trample as long as you control six or more creatures." (Jetmir, Nexus of Revels; CR 611.3a,
 * 613.4c, 613.1f). A group statement whose "also" only says it adds to what an earlier ability of the same card gives: each one is its own static ability with its own condition, so
 * the IR is the one of the statement without "also". Not read: a condition before the statement, no condition, "also" on a single subject, a condition the static grammar does not read.
 */
export const STATIC_GROUP_ALSO_CONDITIONAL_SUFFIX = defineRule<IrStatic>({
  id: 'static.group-also-conditional-suffix',
  family: 'static',
  leading: [],
  cites: [
    'CR 611.3a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Creatures you control also get +1/+0 and have trample as long as you control six or more creatures.',
    'Creatures you control also have flying as long as you control three or more artifacts.',
  ],
  rejects: [
    'Creatures you control also get +1/+0 and have trample as long as you control six or more creatures',
    'Creatures you control also get +1/+0 and have trample.',
    'As long as you control six or more creatures, creatures you control also get +1/+0.',
    'Creatures you control also get +1/+0 as long as you control a banana.',
    '~ also gets +1/+0 as long as you control six or more creatures.',
  ],
  parse: (ctx, pos) => {
    const read = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.plain-permanents'] })),
      literal(' also'),
      predicate('plural'),
      literal(' as long as '),
      STATIC_CONDITION,
      pattern(/\./),
    )(ctx, pos);
    if (!read.ok) return read;
    const [subject, , effects, , condition] = read.value;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects,
        condition,
        span: { start: pos, end: read.pos },
        rule: 'static.group-also-conditional-suffix',
      },
      pos: read.pos,
    };
  },
});

export const GROUP_CONDITIONAL_ALSO_STATIC_RULES = [
  STATIC_GROUP_THEN_CONDITIONAL_ALSO,
  STATIC_GROUP_ALSO_CONDITIONAL_SUFFIX,
];
