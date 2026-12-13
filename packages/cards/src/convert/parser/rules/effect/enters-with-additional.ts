/**
 * Effect rule of the sentence that adds counters to what the instruction before it put onto the battlefield (Aberrant Return): "Each of them enters with an additional -1/-1 counter
 * on it." (CR 614.1c: "enters with" is a replacement effect; CR 122.6, 122.6a: an object that enters with counters, put on by the controller of the effect). The sentence is not an
 * instruction of its own: the lowering folds it into the `moveToZone` of the sentence before it (`withCounters`), and refuses it after anything else.
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrFlag, IrNameArg } from '../../ir/types';
import { positiveCount } from '../amount/index';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.each-enters-with-additional-counters';

export const EFFECT_EACH_ENTERS_WITH_ADDITIONAL_COUNTERS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 122.6a (Counters)',
    'CR 400.7 (General)',
  ],
  examples: [
    'each of them enters with an additional -1/-1 counter on it',
    'Each of them enters with an additional -1/-1 counter on it',
    'each of them enters with two additional +1/+1 counters on it',
    'each of them enters with an additional finality counter on it',
  ],
  rejects: [
    'each of them enters with a -1/-1 counter on it',
    'each of them enters with an additional -1/-1 counter',
    'each of them enters with additional -1/-1 counters on it',
    'each of them enters with an additional -1/-1 counter on it and draw a card',
    'each of them enters with an additional counter on it',
    'each of those enters with an additional -1/-1 counter on it',
    'each of them enters tapped with an additional -1/-1 counter on it',
    'each of them enters with an additional -1/-1 counters on it',
    'each of them enters with two additional +1/+1 counter on it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('each of them enters with '),
        map(sequence(positiveCount, literal(' additional ')), ([n]) => n),
        pattern(/([+-]\d+\/[+-]\d+|[a-z]+) (counters?) on it(?![\p{L}\p{N}])(?=\.|$)/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count, tail] = r.value.value;
    const plural = (tail[2] ?? '').toLowerCase() === 'counters';
    // "an additional counter" (one) is singular and "two additional counters" plural: a mismatch is not English.
    if (plural !== count > 1) return fail(ctx, pos);
    const span = r.value.span;
    const counter: IrNameArg = {
      kind: 'name',
      name: (tail[1] ?? '').toLowerCase(),
      span,
      rule: ID,
    };
    const amount: IrAmount = { kind: 'number', value: count, span };
    const each: IrFlag = { kind: 'flag', value: true, span, rule: ID };
    return {
      ok: true,
      value: [
        makeClause(ID, 'entersWithAdditionalCounters', { count: amount, counter, each }, span),
      ],
      pos: r.pos,
    };
  },
});

const IF_TYPE_ID = 'effect.if-type-enters-with-additional-counters';

/**
 * `effect.if-type-enters-with-additional-counters`: "If a Hero enters this way, it enters with two additional +1/+1 counters on it." (Heroic Return, Winter Soldier; CR 614.1c: "enters
 * with" is a replacement effect; CR 122.6, 205.3m): the permanent the sentence before it put onto the battlefield enters with the counters only when it is a creature of that type. Like
 * `effect.each-enters-with-additional-counters` it is not an instruction of its own: the lowering folds it into the `moveToZone` of the sentence before it (`withCounters` with
 * `ifSubtype`), and refuses it after anything else. Not read: a card type or a quality in place of a creature type, a singular and a plural that disagree, no "this way", "it" for
 * another object, a counter said without "additional", something after the counters.
 */
export const EFFECT_IF_TYPE_ENTERS_WITH_ADDITIONAL_COUNTERS = defineRule<Clauses>({
  id: IF_TYPE_ID,
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 205.3m (Subtypes)',
    'CR 400.7 (General)',
  ],
  examples: [
    'if a Hero enters this way, it enters with two additional +1/+1 counters on it',
    'If a Hero enters this way, it enters with an additional +1/+1 counter on it',
    'if an Elf enters this way, it enters with an additional +1/+1 counter on it',
    'if a Zombie enters this way, it enters with three additional -1/-1 counters on it',
  ],
  rejects: [
    'if a creature enters this way, it enters with an additional +1/+1 counter on it',
    'if a hero enters this way, it enters with an additional +1/+1 counter on it',
    'if a Hero enters, it enters with an additional +1/+1 counter on it',
    'if a Hero enters this way, it enters with a +1/+1 counter on it',
    'if a Hero enters this way, it enters with an additional +1/+1 counter',
    'if a Hero enters this way, it enters with two additional +1/+1 counter on it',
    'if a Hero enters this way, it enters with an additional +1/+1 counters on it',
    'if a Hero enters this way, they enter with an additional +1/+1 counter on it',
    'if a Hero enters this way, it enters with an additional +1/+1 counter on it and draw a card',
    'if a Hero enters this way, it enters tapped with an additional +1/+1 counter on it',
    'if an Hero enters this way, it enters with an additional +1/+1 counter on it',
    'if a Hero enters this way, it enters with additional +1/+1 counters on it',
    'if a Hero enters this way, each of them enters with an additional +1/+1 counter on it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/if an? ([\p{L}]+) enters this way, it enters with /iu),
        map(sequence(positiveCount, literal(' additional ')), ([n]) => n),
        pattern(/([+-]\d+\/[+-]\d+|[a-z]+) (counters?) on it(?![\p{L}\p{N}])(?=\.|$)/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [head, count, tail] = r.value.value;
    const type = head[1] ?? '';
    // "a Hero": the article agrees with the word (an before a vowel), and the word is a creature type.
    const vowel = /^[AEIOU]/u.test(type);
    if (!CREATURE_TYPES.has(type) || (head[0] ?? '').toLowerCase().startsWith('if an ') !== vowel) {
      return fail(ctx, pos);
    }
    const plural = (tail[2] ?? '').toLowerCase() === 'counters';
    // "an additional counter" (one) is singular and "two additional counters" plural: a mismatch is not English.
    if (plural !== count > 1) return fail(ctx, pos);
    const span = r.value.span;
    const counter: IrNameArg = {
      kind: 'name',
      name: (tail[1] ?? '').toLowerCase(),
      span,
      rule: IF_TYPE_ID,
    };
    const subtype: IrNameArg = { kind: 'name', name: type, span, rule: IF_TYPE_ID };
    const amount: IrAmount = { kind: 'number', value: count, span };
    return {
      ok: true,
      value: [
        makeClause(
          IF_TYPE_ID,
          'entersWithAdditionalCounters',
          { count: amount, counter, subtype },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const IF_X_ID = 'effect.if-x-cost-enters-with-counters-amount';

/**
 * `effect.if-x-cost-enters-with-counters-amount`: "If its mana cost contains {X}, it enters with a number of +1/+1 counters on it equal to the number of lands you control." (The First
 * Tyrannic War; CR 107.3, 202.1, 614.1c, 122.6, 707.9b): the permanent the sentence before it put onto the battlefield enters with that many counters only when its mana cost has {X} in
 * it. Like `effect.if-type-enters-with-additional-counters` it is not an instruction of its own: the lowering folds it into the `moveToZone` of the sentence before it
 * (`withCountersAmount` with `ifXInManaCost`), and refuses it after anything else. Not read: another condition on the mana cost, another kind of counter, "additional", a count of
 * counters that is not an amount, something after the amount.
 */
export const EFFECT_IF_X_COST_ENTERS_WITH_COUNTERS_AMOUNT = defineRule<Clauses>({
  id: IF_X_ID,
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 107.3 (Mana Cost)',
    'CR 202.1 (Mana Cost and Color)',
    'CR 614.1c (Replacement Effects)',
    'CR 122.6 (Counters)',
  ],
  examples: [
    'if its mana cost contains {X}, it enters with a number of +1/+1 counters on it equal to the number of lands you control',
    'If its mana cost contains {X}, it enters with a number of +1/+1 counters on it equal to the number of creatures you control',
  ],
  rejects: [
    'if its mana cost contains {X}, it enters with a +1/+1 counter on it',
    'if its mana cost contains {X}, it enters with a number of -1/-1 counters on it equal to the number of lands you control',
    'if its mana cost contains {2}, it enters with a number of +1/+1 counters on it equal to the number of lands you control',
    'if its mana cost contains {X}, it enters with a number of additional +1/+1 counters on it equal to the number of lands you control',
    'if its mana value is 2, it enters with a number of +1/+1 counters on it equal to the number of lands you control',
    'if its mana cost contains {X}, they enter with a number of +1/+1 counters on it equal to the number of lands you control',
    'if its mana cost contains {X}, it enters with a number of +1/+1 counters equal to the number of lands you control',
    'if its mana cost contains {X}, it enters with a number of +1/+1 counters on it equal to the number of lands you control and draw a card',
    'if its mana cost contains {X}, it enters with a number of +1/+1 counters on it equal to',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(
        /if its mana cost contains \{X\}, it enters with a number of \+1\/\+1 counters on it equal to /iu,
      ),
      family<IrAmount>('amount'),
      pattern(/(?=\.|$)/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, amount] = r.value;
    const span = { start: pos, end: r.pos };
    const counter: IrNameArg = { kind: 'name', name: '+1/+1', span, rule: IF_X_ID };
    return {
      ok: true,
      value: [makeClause(IF_X_ID, 'entersWithCountersAmountIfX', { amount, counter }, span)],
      pos: r.pos,
    };
  },
});

export const ENTERS_WITH_ADDITIONAL_EFFECT_RULES = [
  EFFECT_EACH_ENTERS_WITH_ADDITIONAL_COUNTERS,
  EFFECT_IF_TYPE_ENTERS_WITH_ADDITIONAL_COUNTERS,
  EFFECT_IF_X_COST_ENTERS_WITH_COUNTERS_AMOUNT,
].map(quietly);
