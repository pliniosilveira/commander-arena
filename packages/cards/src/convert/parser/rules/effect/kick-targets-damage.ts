/**
 * Effect rule of the Arm for Battle deck (Comet Storm): "Choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of them." (CR 702.33c,
 * 601.2b-c: the kicks are announced with X and the targets chosen after them, one target and one more for each kick; CR 115.3: no target is chosen twice; CR 120.3: damage). The two
 * sentences are one instruction that `splitSentences` keeps together; the clause is the engine's `dealDamage` to the targets of a `countKicks` slot of any target.
 */
import { literal, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { DAMAGE_AMOUNT } from './bite';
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

export const KICK_TARGETS_DAMAGE_EFFECT_RULES = [EFFECT_CHOOSE_KICK_TARGETS_DEAL_DAMAGE].map(
  quietly,
);
