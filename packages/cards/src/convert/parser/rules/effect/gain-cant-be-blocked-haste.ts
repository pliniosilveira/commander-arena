/**
 * Effect rule of the Scrappy Survivors deck (Agility Bobblehead): "Up to X target creatures you control each gain haste until end of turn and can't be blocked this turn except by
 * creatures with haste." One slot of targets that gain keywords and, for the turn, can't be blocked except by creatures with haste, in one sentence.
 */
import { fail, literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg, IrDuration, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { gainParser } from './gain';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.gain-keyword-targets-cant-be-blocked-haste';

/**
 * `effect.gain-keyword-targets-cant-be-blocked-haste`: "up to two target creatures you control each gain haste until end of turn and can't be blocked this turn except by creatures
 * with haste" (CR 115.1, 601.2c, 611.2a, 613.1f, 509.1b, 702.10, 514.2): the engine's `grantKeyword` per keyword and a `restrict` of `cantBeBlocked` whose `blockers` are every creature
 * without haste (read as blockers are declared), all on the creatures chosen as the ability is put on the stack. "Each" is the same as saying nothing. Not read: a singular subject,
 * another exception, a missing duration or "this turn", a rider after the exception.
 */
export const EFFECT_GAIN_KEYWORD_TARGETS_CANT_BE_BLOCKED_HASTE = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['up'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 509.1b (Declare Blockers Step)',
    'CR 702.10 (Haste)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "up to two target creatures you control each gain haste until end of turn and can't be blocked this turn except by creatures with haste",
    'up to two target creatures you control gain haste until end of turn and can’t be blocked this turn except by creatures with haste',
    "up to three target creatures each gain haste and trample until end of turn and can't be blocked this turn except by creatures with haste",
  ],
  rejects: [
    "up to two target creatures you control each gain haste until end of turn and can't be blocked this turn",
    "up to two target creatures you control each gain haste until end of turn and can't be blocked this turn except by creatures with flying",
    "up to two target creatures you control each gain haste and can't be blocked this turn except by creatures with haste",
    "up to two target creatures you control each gain haste until end of turn and can't be blocked except by creatures with haste",
    "up to two target creatures you control each gain haste until end of turn and can't be blocked this turn except by creatures with haste.",
    "up to one target creature you control gains haste until end of turn and can't be blocked this turn except by creatures with haste",
    "up to two target creatures you control each gain haste until end of turn and can't be blocked this turn except by creatures with haste and draw a card",
  ],
  parse: (ctx, pos) => {
    const gained = gainParser(
      RULE,
      ['noun.target-permanent'],
      true,
      undefined,
      undefined,
      // "each" only repeats that every chosen creature gains the keywords.
      map(
        sequence(
          satisfy(
            family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
            (subject) => subject.upTo === true && subject.plural,
          ),
          optional(literal(' each'), null),
        ),
        ([subject]) => subject,
      ),
    )(ctx, pos);
    if (!gained.ok) return gained;
    const last = gained.value[gained.value.length - 1];
    const objects = last?.args.objects;
    if (last === undefined || objects === undefined) return fail(ctx, pos);
    const blocked = spanned(
      pattern(
        /(?: and can['’]t be blocked this turn except by creatures with haste)(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, gained.pos);
    if (!blocked.ok) return blocked;
    const { span } = blocked.value;
    const restriction: IrArg = {
      kind: 'restrictionKind',
      restriction: 'cantBeBlocked',
      blockers: { types: ['creature'], notKeywords: ['haste'], raw: 'creatures with haste' },
      span,
      rule: RULE,
    };
    const forTurn: IrDuration = { kind: 'duration', scope: 'thisTurn', span, rule: RULE };
    const restrict = {
      ...makeClause(RULE, 'restrict', { objects, restriction }, span),
      duration: forTurn,
    };
    return {
      ok: true,
      value: [...gained.value.slice(0, -1), { ...last, connector: 'and' as const }, restrict],
      pos: blocked.pos,
    };
  },
});

const THOSE_RULE = 'effect.restrict-those-except-haste';

/**
 * `effect.restrict-those-except-haste`: "They can't be blocked this turn except by creatures with haste." (Run for Your Life; CR 509.1b, 611.2c, 702.10): the second sentence
 * after the targets were given haste. The same restriction as above, on the creatures the earlier sentence named. Only the words "creatures with haste".
 */
export const EFFECT_RESTRICT_THOSE_EXCEPT_HASTE = defineRule<Clauses>({
  id: THOSE_RULE,
  family: 'effect',
  leading: ['they'],
  cites: ['CR 509.1b (Declare Blockers Step)', 'CR 702.10 (Haste)', 'CR 514.2 (Cleanup Step)'],
  examples: [
    "They can't be blocked this turn except by creatures with haste",
    'They can’t be blocked this turn except by creatures with haste',
  ],
  rejects: [
    "They can't be blocked this turn except by creatures with flying",
    "They can't be blocked except by creatures with haste",
    "They can't be blocked this turn except by creatures with haste and draw a card",
    "It can't be blocked this turn except by creatures with haste",
  ],
  parse: (ctx, pos) => {
    const subject = family<IrNoun>('noun', { only: ['noun.they'] })(ctx, pos);
    if (!subject.ok) return subject;
    const blocked = spanned(
      pattern(/ can['’]t be blocked this turn except by creatures with haste(?![\p{L}\p{N}])/iu),
    )(ctx, subject.pos);
    if (!blocked.ok) return blocked;
    const { span } = blocked.value;
    const restriction: IrArg = {
      kind: 'restrictionKind',
      restriction: 'cantBeBlocked',
      blockers: { types: ['creature'], notKeywords: ['haste'], raw: 'creatures with haste' },
      span,
      rule: THOSE_RULE,
    };
    const forTurn: IrDuration = { kind: 'duration', scope: 'thisTurn', span, rule: THOSE_RULE };
    const restrict = {
      ...makeClause(THOSE_RULE, 'restrict', { objects: subject.value, restriction }, span),
      duration: forTurn,
    };
    return { ok: true, value: [restrict], pos: blocked.pos };
  },
});

/** Quiet: a line this rule does not read stops where it always did. */
export const GAIN_CANT_BE_BLOCKED_HASTE_EFFECT_RULES = [
  quietly(EFFECT_GAIN_KEYWORD_TARGETS_CANT_BE_BLOCKED_HASTE),
  quietly(EFFECT_RESTRICT_THOSE_EXCEPT_HASTE),
];
