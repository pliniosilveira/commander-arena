/**
 * The pieces of "Choose target spell or ability with one or more targets. Roll a d20 and add the greatest power among creatures you control. 1—14 | You may choose new targets for that spell
 * or ability. 15+ | ... Then copy it. You may choose new targets for the copy." (Wyll's Reversal; CR 115.1, 115.7d, 706.2, 707.10, 707.10c). The first sentence declares the target, the
 * rows name it as "that spell or ability". Lowered in lower/retarget-roll.ts.
 */
import { fail, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { VALUE } from '../amount/value';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

/** A rule that reads one fixed instruction into a clause of `verb`. */
const fixed = (
  id: string,
  verb: string,
  leading: string,
  regex: RegExp,
  cites: readonly string[],
  examples: readonly string[],
  rejects: readonly string[],
) =>
  defineRule<Clauses>({
    id,
    family: 'effect',
    leading: [leading],
    cites: [...cites],
    examples: [...examples],
    rejects: [...rejects],
    parse: (ctx, pos) => {
      const r = pattern(regex)(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: [makeClause(id, verb, {}, { start: pos, end: r.pos })],
        pos: r.pos,
      };
    },
  });

/**
 * `effect.choose-target-spell-with-targets`: "choose target spell or ability with one or more targets" (CR 115.1, 601.2c): the target is chosen as the spell is cast and the sentences after it
 * say "that spell or ability" and "it". The noun "target spell" carries the reference.
 */
export const EFFECT_CHOOSE_TARGET_WITH_TARGETS = defineRule<Clauses>({
  id: 'effect.choose-target-spell-with-targets',
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 115.1 (Targets)', 'CR 601.2c (Casting Spells)'],
  examples: ['choose target spell or ability with one or more targets'],
  rejects: ['choose target spell or ability', 'choose target spell with one or more targets'],
  parse: (ctx, pos) => {
    const head = pattern(/choose (?=target spell or ability with one or more targets)/iu)(ctx, pos);
    if (!head.ok) return head;
    const noun = family<IrNoun>('noun', { only: ['noun.target-spell'] })(ctx, head.pos);
    if (!noun.ok) return fail(ctx, pos);
    const tail = pattern(/ or ability with one or more targets(?![\p{L}\p{N}])/iu)(ctx, noun.pos);
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.choose-target-spell-with-targets',
          'chooseStackWithTargets',
          { objects: noun.value },
          { start: pos, end: tail.pos },
        ),
      ],
      pos: tail.pos,
    };
  },
});

export const EFFECT_NEW_TARGETS_FOR_THAT = fixed(
  'effect.new-targets-for-that-spell',
  'retargetThatStack',
  'you',
  /(?:you may )?choose new targets for that spell or ability(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
  ['CR 115.7d (Targets)'],
  ['you may choose new targets for that spell or ability'],
  [
    'you may choose new targets for that spell',
    'you may change the target of that spell or ability',
  ],
);

/** `effect.roll-die-add-greatest-power`: "roll a d20 and add the greatest power among creatures you control" (CR 706.1, 706.2): the result is the natural result plus the power, read as the die is rolled. */
export const EFFECT_ROLL_DIE_ADD_GREATEST_POWER = defineRule<Clauses>({
  id: 'effect.roll-die-add-greatest-power',
  family: 'effect',
  leading: ['roll'],
  cites: ['CR 706.1 (Rolling a Die)', 'CR 706.2 (Rolling a Die)'],
  examples: ['roll a d20 and add the greatest power among creatures you control'],
  rejects: [
    'roll a d20',
    'roll a d20 and add 2',
    'roll two d20 and add the greatest power among creatures you control',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/roll a d20 and add (?=the greatest power )/iu)(ctx, pos);
    if (!head.ok) return head;
    const amount = VALUE('effect.roll-die-add-greatest-power')(ctx, head.pos);
    if (!amount.ok) return fail(ctx, pos);
    if (!new RegExp(`^${BOUNDARY}`, 'u').test(ctx.text.slice(amount.pos))) return fail(ctx, pos);
    const span = { start: pos, end: amount.pos };
    return {
      ok: true,
      value: [
        makeClause(
          'effect.roll-die-add-greatest-power',
          'roll',
          { sides: { kind: 'number', value: 20, span }, plus: amount.value },
          span,
        ),
      ],
      pos: amount.pos,
    };
  },
});

export const RETARGET_ROLL_EFFECT_RULES = [
  EFFECT_CHOOSE_TARGET_WITH_TARGETS,
  EFFECT_NEW_TARGETS_FOR_THAT,
  EFFECT_ROLL_DIE_ADD_GREATEST_POWER,
];
