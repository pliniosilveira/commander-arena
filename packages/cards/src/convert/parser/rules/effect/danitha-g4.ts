/**
 * Effect rules of group 4 of the Danitha deck (issue 26, D-419): the second line of Golden-Tail Trainer, "Whenever ~ attacks, other modified creatures you control
 * get +X/+X until end of turn, where X is ~'s power." The trigger is `trigger.attacks`, the group of creatures is `noun.other-permanents` (with the filter word
 * "modified", D-416) and the tail "where X is ~'s power" is `amount.where-x`; the lowering is `lower.pump` (`lower/effects-more.ts`).
 */
import { literal, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { gainParser } from './gain';
import { type Clauses, single } from './operands';
import { PUMP_TAIL, pumpArgs } from './pump';

/**
 * `effect.pump-others`: "other creatures you control get +1/+1 until end of turn" (CR 611.2a, 611.2c, 613.4c): every permanent the group describes, except the source of
 * the ability, as the effect resolves (CR 611.2c: the set is fixed then). The group is `noun.other-permanents` ("other creatures you control", "other modified creatures
 * you control", "other nonland permanents you control"), a plural that names a controller or none. Not read: the singular ("another creature you control"), "all other",
 * the verb in the singular, no duration, a second change ("and gain trample").
 */
export const EFFECT_PUMP_OTHERS = defineRule<Clauses>({
  id: 'effect.pump-others',
  family: 'effect',
  leading: ['other'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'other creatures you control get +1/+1 until end of turn',
    'other modified creatures you control get +2/+2 until end of turn',
    'other nonland permanents you control get +1/+0 until end of turn',
    'other creatures you control get +X/+X until end of turn',
    'other modified creatures you control get +X/+X until end of turn',
    // The other creatures of a type (CR 205.3m): the group is fixed as the effect resolves.
    'other Humans you control get +1/+1 until end of turn',
  ],
  rejects: [
    'other creatures you control gets +1/+1 until end of turn',
    'other creatures you control get +1/+1',
    'other creatures you control get +1/+1 until your next turn',
    'other creature you control gets +1/+1 until end of turn',
    'all other creatures you control get +1/+1 until end of turn',
    'other creatures you control get +1/+1 and gain trample until end of turn',
    'other Elves you control gets +1/+1 until end of turn',
    'target creature gets +1/+1 until end of turn',
  ],
  parse: single(
    'effect.pump-others',
    sequence(
      family<IrNoun>('noun', { only: ['noun.other-permanents', 'noun.other-subtype-permanents'] }),
      literal(' get '),
      PUMP_TAIL,
    ),
    ([objects, , [pt, , duration, count]]) => ({
      verb: 'modifyPt',
      args: pumpArgs(objects, pt, count),
      duration,
    }),
  ),
});

/**
 * `effect.gain-keyword-others`: "other creatures you control get +1/+1 and gain trample and haste until end of turn" (issue 345, Agatha of the Vile Cauldron; CR 611.2a, 611.2c,
 * 613.1f, 613.4c): the group of `effect.pump-others` gaining keywords, with or without a pump, as `effect.gain-keyword-all` does for a group that includes the source. Which
 * permanents it means is fixed as the effect resolves. Not read: the singular, "all other", a duration that is not the end of the turn, a verb that does not agree.
 */
export const EFFECT_GAIN_KEYWORD_OTHERS = defineRule<Clauses>({
  id: 'effect.gain-keyword-others',
  family: 'effect',
  leading: ['other'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    'other creatures you control get +1/+1 and gain trample and haste until end of turn',
    'other creatures you control gain trample until end of turn',
    'other creatures you control gain trample and get +1/+0 until end of turn',
    'other creatures you control get +3/+3 and gain haste until end of turn',
    'other nonland permanents you control gain hexproof until end of turn',
    // Heron's Grace Champion: the other creatures of a type, a pump and a keyword.
    'other Humans you control get +1/+1 and gain lifelink until end of turn',
    'other Elves you control gain vigilance until end of turn',
  ],
  rejects: [
    'other creatures you control gains trample until end of turn',
    'other creatures you control gain trample',
    'other creatures you control gain trample until your next turn',
    'all other creatures you control gain trample until end of turn',
    'other creature you control gains trample until end of turn',
    'other Humans you control gains lifelink until end of turn',
    'other creatures you control get +1/+1 until end of turn',
    'creatures you control gain trample until end of turn',
  ],
  parse: gainParser(
    'effect.gain-keyword-others',
    ['noun.other-permanents', 'noun.other-subtype-permanents'],
    true,
  ),
});

/** Quiet: a line this rule does not read ("Other creatures you control have vigilance") stops where it always did. */
export const DANITHA_G4_EFFECT_RULES = [
  quietly(EFFECT_PUMP_OTHERS),
  quietly(EFFECT_GAIN_KEYWORD_OTHERS),
];
