/**
 * The two sentences of Avatar's Wrath: "airbend all other creatures" (CR 701.65a) after a target was chosen, and "your opponents can't cast spells from anywhere other than their
 * hands" for a time (CR 101.2, 601.2a).
 */
import { literal, pattern, sequence } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { type Clauses, operands, single } from './operands';

/**
 * `effect.airbend-all-other-creatures`: "airbend all other creatures": each creature but the one chosen before is exiled, and its owner may cast it for {2}. Not read: another
 * group, "airbend target ...".
 */
export const EFFECT_AIRBEND_ALL_OTHER_CREATURES = defineRule<Clauses>({
  id: 'effect.airbend-all-other-creatures',
  family: 'effect',
  leading: ['airbend'],
  cites: ['CR 701.65a (Airbend)', 'CR 118.9 (Costs)'],
  examples: ['airbend all other creatures'],
  rejects: [
    'airbend all creatures',
    'airbend all other permanents',
    'airbend all other creatures you control',
  ],
  parse: single(
    'effect.airbend-all-other-creatures',
    pattern(new RegExp(`airbend all other creatures${BOUNDARY}(?! you| an| your| with)`, 'iu')),
    () => ({ verb: 'airbendOthers', args: {} }),
  ),
});

/**
 * `effect.airbend-target`: "airbend up to one target creature" (Airbender Ascension, CR 701.65a): the chosen permanents are exiled, and for as long as each stays exiled its owner may
 * cast it for {2}. Not read: a target spell (which is exiled from the stack), "airbend all", a permanent named otherwise than by "target".
 */
export const EFFECT_AIRBEND_TARGET = defineRule<Clauses>({
  id: 'effect.airbend-target',
  family: 'effect',
  leading: ['airbend'],
  cites: ['CR 701.65a (Airbend)', 'CR 118.9 (Costs)'],
  examples: [
    'airbend target creature',
    'airbend up to one target creature',
    // Appa, Steadfast Guardian (CR 115.3, 701.65a): each chosen permanent is airbent; none may be chosen.
    'airbend any number of other target nonland permanents you control',
  ],
  rejects: ['airbend all creatures', 'airbend all other creatures', 'airbend it', 'airbend'],
  parse: single(
    'effect.airbend-target',
    sequence(
      literal('airbend '),
      operands(['noun.any-number-targets', 'noun.target-permanent'], 'effect.airbend-target'),
    ),
    ([, objects]) => ({ verb: 'airbendTargets', args: { objects } }),
  ),
});

/**
 * `effect.opponents-cast-only-from-hand`: "until your next turn, your opponents can't cast spells from anywhere other than their hands". Not read: another player, a kind of spell,
 * another zone, another duration.
 */
export const EFFECT_OPPONENTS_CAST_ONLY_FROM_HAND = defineRule<Clauses>({
  id: 'effect.opponents-cast-only-from-hand',
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 101.2 (Golden Rules)',
    'CR 601.2a (Casting Spells)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    "until your next turn, your opponents can't cast spells from anywhere other than their hands",
  ],
  rejects: [
    "your opponents can't cast spells from anywhere other than their hands",
    "until end of turn, your opponents can't cast spells from anywhere other than their hands",
    "until your next turn, your opponents can't cast creature spells from anywhere other than their hands",
    "until your next turn, your opponents can't cast spells from their graveyards",
  ],
  parse: single(
    'effect.opponents-cast-only-from-hand',
    pattern(
      new RegExp(
        `until your next turn, your opponents can['’]t cast spells from anywhere other than their hands${BOUNDARY}`,
        'iu',
      ),
    ),
    () => ({ verb: 'opponentsCastOnlyFromHand', args: {} }),
  ),
});

export const AIRBEND_EFFECT_RULES = [
  EFFECT_AIRBEND_ALL_OTHER_CREATURES,
  EFFECT_AIRBEND_TARGET,
  EFFECT_OPPONENTS_CAST_ONLY_FROM_HAND,
];
