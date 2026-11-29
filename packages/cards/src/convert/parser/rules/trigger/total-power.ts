/**
 * Trigger rule of Ugin's Mastery: "Whenever you attack with creatures with total power 6 or greater" (CR 508.1, 603.2, 603.2c, 208.1). The engine's `attackBatch` of the controller with
 * `totalPowerAtLeast`: once for the declaration, when the creatures declared have that much power together (their power as they are declared).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.attack-total-power';

/**
 * `trigger.attack-total-power`: "you attack with creatures with total power 6 or greater" (CR 508.1: the attackers are declared together; CR 603.2c: the ability triggers once for the
 * declaration; CR 208.1: the power of each). Any creatures, at least one, and a total power of 1 or more. Not read: "or less", "exactly", another player, a group of creatures that is
 * not just "creatures", "toughness", a total of 0, no number.
 */
export const TRIGGER_ATTACK_TOTAL_POWER = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 208.1 (Power and Toughness)',
  ],
  examples: [
    'you attack with creatures with total power 6 or greater',
    'you attack with creatures with total power 4 or greater',
  ],
  rejects: [
    'you attack with creatures with total power 6 or less',
    'you attack with creatures with total power 6',
    'you attack with creatures with total toughness 6 or greater',
    'you attack with creatures with total power 0 or greater',
    'you attack with Angels with total power 6 or greater',
    'another player attacks with creatures with total power 6 or greater',
    'you attack with creatures with total power or greater',
    'you attack with creatures with total power 6 or greater and',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(literal('you')),
      literal(' attack with creatures with total power '),
      satisfy(quantity, (n) => n >= 1),
      pattern(/ or greater(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [you, , total] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor: makeNoun(ID, you.span, 'you', { raw: 'you' }),
        atLeast: 1,
        totalPowerAtLeast: total,
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const TOTAL_POWER_TRIGGER_RULES = [TRIGGER_ATTACK_TOTAL_POWER].map(quietly);
