/**
 * Effect rule of the Arm for Battle deck (Comet Storm): "Choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of them." (CR 702.33c,
 * 601.2b-c: the kicks are announced with X and the targets chosen after them, one target and one more for each kick; CR 115.3: no target is chosen twice; CR 120.3: damage). The two
 * sentences are one instruction that `splitSentences` keeps together; the clause is the engine's `dealDamage` to the targets of a `countKicks` slot of any target.
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrCounterSpec, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { DAMAGE_AMOUNT } from './bite';
import { COUNTER_NAME } from './counters';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.choose-kick-targets-deal-damage';
const HEAD = 'choose any target, then choose another target for each time ~ was kicked. ~ deals ';

export const EFFECT_CHOOSE_KICK_TARGETS_DEAL_DAMAGE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 702.33c (Kicker)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2c (Casting Spells)',
    'CR 115.3 (Targets)',
    'CR 120.3 (Damage)',
  ],
  examples: [
    'choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of them',
    'choose any target, then choose another target for each time ~ was kicked. ~ deals 2 damage to each of them',
  ],
  rejects: [
    'choose any target, then choose another target for each time ~ was kicked',
    'choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of those creatures',
    'choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of the targets',
    'choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to one of them',
    'choose any target, then choose another target for each time ~ was cast. ~ deals X damage to each of them',
    'choose target creature, then choose another target for each time ~ was kicked. ~ deals X damage to each of them',
    'choose any target, then choose another target. ~ deals X damage to each of them',
  ],
  parse: (ctx, pos) => {
    const head = literal(HEAD)(ctx, pos);
    if (!head.ok) return head;
    const tail = sequence(DAMAGE_AMOUNT, literal(' to each of them'))(ctx, head.pos);
    if (!tail.ok) return tail;
    const [amount]: [IrAmount, string] = tail.value;
    const span = { start: pos, end: tail.pos };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { anyTarget: true, raw: 'any target' },
      upTo: false,
      plural: true,
      other: false,
      countKicks: true,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'dealDamage', { amount, to: noun }, span)],
      pos: tail.pos,
    };
  },
});

const COUNTERS_ID = 'effect.choose-kick-creature-targets-put-counters';
const COUNTERS_HEAD =
  'choose target creature, then choose another target creature for each time ~ was kicked. put ';

/**
 * Strength of the Tajuru: "Choose target creature, then choose another target creature for each time ~ was kicked. Put X +1/+1 counters on each of them." (CR 702.33c, 601.2b-c: one
 * creature and one more for each kick, chosen after the kicks and X are announced; CR 115.3: no creature is chosen twice; CR 122.6: counters put on each of them, CR 608.2b: on each one
 * still a legal target as it resolves). The clause is the engine's `addCounters` on the targets of a `countKicks` slot of creatures. Only a plain "target creature" is read.
 */
export const EFFECT_CHOOSE_KICK_CREATURE_TARGETS_PUT_COUNTERS = defineRule<Clauses>({
  id: COUNTERS_ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 702.33c (Kicker)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2c (Casting Spells)',
    'CR 115.3 (Targets)',
    'CR 122.6 (Counters)',
  ],
  examples: [
    'choose target creature, then choose another target creature for each time ~ was kicked. put X +1/+1 counters on each of them',
    'choose target creature, then choose another target creature for each time ~ was kicked. put two +1/+1 counters on each of them',
    'choose target creature, then choose another target creature for each time ~ was kicked. put a +1/+1 counter on each of them',
  ],
  rejects: [
    'choose target creature, then choose another target creature for each time ~ was kicked',
    'choose target creature, then choose another target creature for each time ~ was kicked. put X +1/+1 counters on each of those creatures',
    'choose target creature, then choose another target creature for each time ~ was kicked. put X +1/+1 counters on one of them',
    'choose target creature, then choose another target creature for each time ~ was kicked. put X counters on each of them',
    'choose target creature, then choose another target creature for each time ~ was cast. put X +1/+1 counters on each of them',
    'choose target creature, then choose another target creature. put X +1/+1 counters on each of them',
    'choose target permanent, then choose another target permanent for each time ~ was kicked. put X +1/+1 counters on each of them',
    'choose target creature you control, then choose another target creature you control for each time ~ was kicked. put X +1/+1 counters on each of them',
    'choose any target, then choose another target for each time ~ was kicked. put X +1/+1 counters on each of them',
  ],
  parse: (ctx, pos) => {
    const head = literal(COUNTERS_HEAD)(ctx, pos);
    if (!head.ok) return head;
    const tail = sequence(
      family<IrAmount>('amount', { only: ['amount.number', 'amount.article', 'amount.x'] }),
      literal(' '),
      map(
        spanned(pattern(COUNTER_NAME)),
        ({ value, span }): IrCounterSpec => ({
          kind: 'counterSpec',
          name: value[0].toLowerCase(),
          span,
          rule: COUNTERS_ID,
        }),
      ),
      pattern(/ counters? on each of them(?![\p{L}\p{N}'’])/iu),
    )(ctx, head.pos);
    if (!tail.ok) return tail;
    const [count, , counter] = tail.value;
    const span = { start: pos, end: tail.pos };
    const from = pos + 'choose '.length;
    const target = family<IrNoun>('noun', { only: ['noun.target-permanent'] })(ctx, from);
    // The creature of the first half: one plain "target creature", no other word of a filter.
    if (!target.ok || ctx.text.slice(from, target.pos) !== 'target creature') {
      return fail(ctx, pos);
    }
    const noun: IrNoun = {
      ...target.value,
      plural: true,
      countKicks: true,
      span,
      rule: COUNTERS_ID,
    };
    return {
      ok: true,
      value: [makeClause(COUNTERS_ID, 'addCounters', { count, counter, objects: noun }, span)],
      pos: tail.pos,
    };
  },
});

export const KICK_TARGETS_DAMAGE_EFFECT_RULES = [
  EFFECT_CHOOSE_KICK_TARGETS_DEAL_DAMAGE,
  EFFECT_CHOOSE_KICK_CREATURE_TARGETS_PUT_COUNTERS,
].map(quietly);
