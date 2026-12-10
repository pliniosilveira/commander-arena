/**
 * "that creature has power 7 or greater" (Yavimaya Bloomsage, CR 208.1, 608.2c): a test of the power of the permanent an earlier instruction of the text named
 * ("put a +1/+1 counter on target creature you control. Then if that creature has power 7 or greater, ..."), read as it is now, after the counter. The engine's
 * `objectMatches` with a power comparison, in a `conditional` effect.
 */
import { fail, pattern } from '../../combinators';
import type { IrCondition, IrFilter, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.that-object-power`: "~ has power 7 or greater" (Cloud, Ex-SOLDIER: the permanent with the ability), "that creature has power 7 or greater", "that permanent has power 3 or less". The number is a digit string; the direction is "or greater"
 * or "or less". Not read: a word for the number, "or more", a missing direction, a player or a card, and the past tense.
 */
export const CONDITION_THAT_OBJECT_POWER = defineRule<IrCondition>({
  id: 'condition.that-object-power',
  family: 'condition',
  leading: ['that', '~', 'it'],
  cites: ['CR 208.1 (Power and Toughness)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'that creature has power 7 or greater',
    'that creature has power 3 or less',
    'that permanent has power 4 or greater',
    // Aradesh, the Founder (CR 208.1, 608.2c): the same test said with a possessive, of the creature the attack trigger is about.
    "that creature's power is 4 or greater",
    'that creature’s power is 3 or less',
    // Limit Break deck, group 1 (Cloud, Ex-SOLDIER, CR 208.1): the permanent with the ability, as it is now.
    '~ has power 7 or greater',
    '~ has power 3 or less',
    // Level Up (CR 208.1, 608.2c): "it" is the permanent an earlier instruction of the text named, as it is now.
    'it has power 10 or greater',
    'it has power 3 or less',
  ],
  rejects: [
    'it has power',
    'it has power ten or greater',
    'it has power 10 or more',
    'it had power 10 or greater',
    'it has toughness 10 or greater',
    'its power is 10 or greater',
    'that creature has power',
    'that creature has power seven or greater',
    'that creature has power 7 or more',
    'that creature has power 7',
    'that creature had power 7 or greater',
    'that card has power 7 or greater',
    'that creature has toughness 7 or greater',
    'that creature has power X or greater',
    'those creatures have power 7 or greater',
    '~ has power',
    '~ has power seven or greater',
    '~ has power 7 or more',
    '~ had power 7 or greater',
  ],
  parse: (ctx, pos) => {
    const own = pattern(/~ has power (\d+) or (greater|less)(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (own.ok) {
      const value = Number(own.value[1]);
      if (!Number.isSafeInteger(value)) return fail(ctx, pos);
      const self: IrNoun = {
        kind: 'noun',
        det: 'self',
        filter: { raw: '~' },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + 1 },
        rule: 'condition.that-object-power',
      };
      const filter: IrFilter = {
        power: { cmp: (own.value[2] ?? '').toLowerCase() === 'less' ? 'atMost' : 'atLeast', value },
        raw: own.value[0],
      };
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'objectMatches', who: self, filter },
          span: { start: pos, end: own.pos },
          rule: 'condition.that-object-power',
        },
        pos: own.pos,
      };
    }
    const r = pattern(
      /(?:that (creature|permanent)(?:['’]s power is| has power)|it has power) (\d+) or (greater|less)(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const value = Number(r.value[2]);
    if (!Number.isSafeInteger(value)) return fail(ctx, pos);
    const subject = r.value[1] === undefined ? 'it' : `that ${r.value[1].toLowerCase()}`;
    const that: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: subject },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + subject.length },
      rule: 'condition.that-object-power',
    };
    const filter: IrFilter = {
      power: { cmp: (r.value[3] ?? '').toLowerCase() === 'less' ? 'atMost' : 'atLeast', value },
      raw: r.value[0],
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: that, filter },
        span: { start: pos, end: r.pos },
        rule: 'condition.that-object-power',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.that-object-greater-power-than-self`: "that creature has greater power than ~" (Conformer Shuriken, CR 208.1, 608.2c): the power of the permanent an earlier instruction of the
 * text named, as it is now, against the power of the permanent with the ability ("~"; for a granted ability that is the creature that has it). The engine's `objectMatches` with
 * `powerGreaterThanSource`, in a `conditional` effect; the lowering remembers the object, for "equal to the difference" after it. Not read: another comparison ("less", "at least",
 * "equal"), "its power", a player or a card, a stat other than power, the past tense, a plural.
 */
export const CONDITION_THAT_OBJECT_GREATER_POWER_THAN_SELF = defineRule<IrCondition>({
  id: 'condition.that-object-greater-power-than-self',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 208.1 (Power and Toughness)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['that creature has greater power than ~', 'that permanent has greater power than ~'],
  rejects: [
    'that creature has greater power than',
    'that creature has lesser power than ~',
    'that creature has greater toughness than ~',
    'that creature has greater power than its controller',
    'that creature had greater power than ~',
    'that card has greater power than ~',
    'those creatures have greater power than ~',
    "that creature has greater power than ~'s toughness",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/that (creature|permanent) has greater power than ~(?![\p{L}\p{N}'’])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const that: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: `that ${(r.value[1] ?? '').toLowerCase()}` },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 5 + (r.value[1] ?? '').length },
      rule: 'condition.that-object-greater-power-than-self',
    };
    const filter: IrFilter = { powerGreaterThanSource: true, raw: r.value[0] };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: that, filter },
        span: { start: pos, end: r.pos },
        rule: 'condition.that-object-greater-power-than-self',
      },
      pos: r.pos,
    };
  },
});
