/**
 * Effect rule of "you may have other attacking creatures get +X/+X until end of turn, where X is ~'s power" (Cultivator of Blades, CR 603.5, 611.2a, 611.2c, 613.4c):
 * the causative of `effect.pump-others`. The "you may" is the sentence's own prefix (the controller is asked as the ability resolves, CR 603.5), so the rule reads what
 * follows it; the tail "where X is ~'s power" is `amount.where-x`; the lowering is the one of `effect.pump-others` (`lower.pump`).
 */
import { literal, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';
import { PUMP_TAIL, pumpArgs } from './pump';

/**
 * `effect.have-pump-others`: "have other attacking creatures get +X/+X until end of turn" (CR 611.2a, 611.2c, 613.4c): every permanent the group describes, except the
 * source of the ability, as the effect resolves (CR 611.2c: the set is fixed then). The group is `noun.other-permanents` ("other attacking creatures", "other creatures you
 * control"). Not read: the singular, "all other", the verb with an "s", no duration, no "have", a second change ("and gain trample").
 */
export const EFFECT_HAVE_PUMP_OTHERS = defineRule<Clauses>({
  id: 'effect.have-pump-others',
  family: 'effect',
  leading: ['have'],
  cites: [
    'CR 603.5 (Triggered Abilities)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'have other attacking creatures get +1/+1 until end of turn',
    'have other attacking creatures get +X/+X until end of turn',
    'have other creatures you control get +2/+0 until end of turn',
  ],
  rejects: [
    'have other attacking creatures gets +1/+1 until end of turn',
    'have other attacking creatures get +1/+1',
    'have other attacking creature get +1/+1 until end of turn',
    'have all other attacking creatures get +1/+1 until end of turn',
    'have other attacking creatures get +1/+1 and gain trample until end of turn',
    'other attacking creatures get +1/+1 until end of turn',
    'have target creature get +1/+1 until end of turn',
  ],
  parse: single(
    'effect.have-pump-others',
    sequence(
      literal('have '),
      family<IrNoun>('noun', { only: ['noun.other-permanents'] }),
      literal(' get '),
      PUMP_TAIL,
    ),
    ([, objects, , [pt, , duration, count]]) => ({
      verb: 'modifyPt',
      args: pumpArgs(objects, pt, count),
      duration,
    }),
  ),
});

export const HAVE_PUMP_OTHERS_EFFECT_RULES = [EFFECT_HAVE_PUMP_OTHERS];
