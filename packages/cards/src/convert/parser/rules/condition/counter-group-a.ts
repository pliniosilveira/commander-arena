/**
 * Conditions of the Final Fantasy X counter group (Wakka, Devoted Guardian; Shelinda, Yevon Acolyte): "a counter was put on ~ this turn" and "its power is less than ~'s power".
 */
import { fail, pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule, spanned } from '../registry';

const END = "(?![\\p{L}\\p{N}'’])";

/**
 * `condition.counter-was-put-on-self-this-turn`: "a counter was put on ~ this turn", "a +1/+1 counter was put on ~ this turn" (CR 122.6, 603.4: a counter put on the permanent with the
 * ability this turn by any player, or by none, read from what happened this turn). The kind of counter is the one the text names, any when it says only "a counter". Not read: "one or
 * more", "counters", another permanent than `~`, "it", "you put", the present tense, another span of time ("last turn"), no "this turn".
 */
export const CONDITION_COUNTER_PUT_ON_SELF_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.counter-was-put-on-self-this-turn',
  family: 'condition',
  leading: ['a'],
  cites: ['CR 122.6 (Counters)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'a counter was put on ~ this turn',
    'a +1/+1 counter was put on ~ this turn',
    'a charge counter was put on ~ this turn',
  ],
  rejects: [
    'a counter was put on ~',
    'a counter was put on it this turn',
    'a counter was put on a creature this turn',
    'a counter was put on target creature this turn',
    'one or more counters were put on ~ this turn',
    'a counter is put on ~ this turn',
    'a counter was put on ~ last turn',
    'a counters was put on ~ this turn',
    'a counter was put on ~ this turn and',
    'a counter was put on ~ this turn or',
    'you put a counter on ~ this turn',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `an? (?:([+-]\\d+\\/[+-]\\d+|[a-z]+) )?counter was put on ~ this turn${END}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const kind = r.value.value[1]?.toLowerCase();
    // "a counter" read as the kind "counter" when the optional kind swallows it: the word "counter" is no kind.
    if (kind === 'counter') return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'counterPutOnSelf', ...(kind === undefined ? {} : { counter: kind }) },
        span: r.value.span,
        rule: 'condition.counter-was-put-on-self-this-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.you-put-counters-on-self-this-turn`: "you've put one or more +1/+1 counters on ~ this turn" (Beast, Erudite Aerialist; CR 122.6, 611.3a: counters the controller put on the
 * permanent with the ability this turn, read from what happened this turn). The engine's `counterPutOnThisThisTurn` with `by: 'you'`; a counter another player put, or none, does not count.
 * Not read: "a counter", a count other than "one or more", another permanent than `~`, "it", the past tense without "you've", another span of time, no "this turn".
 */
export const CONDITION_YOU_PUT_COUNTERS_ON_SELF_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.you-put-counters-on-self-this-turn',
  family: 'condition',
  leading: ["you've", 'you’ve', 'you'],
  cites: ['CR 122.6 (Counters)', 'CR 611.3a (Continuous Effects from Static Abilities)'],
  examples: [
    "you've put one or more +1/+1 counters on ~ this turn",
    'you’ve put one or more +1/+1 counters on ~ this turn',
    'you have put one or more +1/+1 counters on ~ this turn',
    "you've put one or more charge counters on ~ this turn",
  ],
  rejects: [
    "you've put one or more +1/+1 counters on ~",
    "you've put one or more +1/+1 counters on ~ this turn.",
    "you've put a +1/+1 counter on ~ this turn",
    "you've put one or more counters on ~ this turn",
    "you've put one or more +1/+1 counters on it this turn",
    "you've put one or more +1/+1 counters on a creature this turn",
    "you've put one or more +1/+1 counters on ~ last turn",
    "you've put two or more +1/+1 counters on ~ this turn",
    'you put one or more +1/+1 counters on ~ this turn',
    "an opponent's put one or more +1/+1 counters on ~ this turn",
    "you've put one or more +1/+1 counters on ~ this turn and",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `you(?:['’]ve| have) put one or more ([+-]\\d+\\/[+-]\\d+|[a-z]+) counters on ~ this turn${END}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const kind = r.value.value[1]?.toLowerCase();
    if (kind === undefined || kind === 'counters') return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'counterPutOnSelf', counter: kind, byYou: true },
        span: r.value.span,
        rule: 'condition.you-put-counters-on-self-this-turn',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.its-power-less-than-self`: "its power is less than ~'s power" (CR 208.1, 113.7a, 608.2c: the power the permanent the trigger is about has now, or had as it left the
 * battlefield, against the power of the permanent with the ability, read as the instruction comes up). "Its" is a pronoun the lowering reads of the permanent the trigger is about.
 * The engine's `subjectPowerLessThanThis`. Not read: another comparison ("at most", "greater than", "equal to"), toughness, another permanent than `~`, "that creature's power", the past
 * tense, a missing "power" at the end.
 */
export const CONDITION_ITS_POWER_LESS_THAN_SELF = defineRule<IrCondition>({
  id: 'condition.its-power-less-than-self',
  family: 'condition',
  leading: ['its'],
  cites: [
    'CR 208.1 (Power/Toughness)',
    'CR 113.7a (Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ["its power is less than ~'s power", 'its power is less than ~’s power'],
  rejects: [
    "its power is less than ~'s toughness",
    "its toughness is less than ~'s toughness",
    "its power is less than or equal to ~'s power",
    "its power is greater than ~'s power",
    "its power was less than ~'s power",
    "its power is less than ~'s",
    'its power is less than ~ power',
    "that creature's power is less than ~'s power",
    "its power is less than another creature's power",
    "its power is less than ~'s power and",
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`its power is less than ~['’]s power${END}`, 'iu')))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'subjectPowerLessThanSelf' },
        span: r.value.span,
        rule: 'condition.its-power-less-than-self',
      },
      pos: r.pos,
    };
  },
});

export const COUNTER_GROUP_A_CONDITION_RULES = [
  CONDITION_COUNTER_PUT_ON_SELF_THIS_TURN,
  CONDITION_ITS_POWER_LESS_THAN_SELF,
  CONDITION_YOU_PUT_COUNTERS_ON_SELF_THIS_TURN,
];
