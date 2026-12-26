/**
 * Effect rules of Rise and Shine (CR 608.2c, 611.2a, 613.1d, 613.4b): a noncreature artifact becomes a 0/0 artifact creature for good, then counters go on those that did; and of
 * Masterful Replication: each other artifact becomes a copy of the chosen one for the turn.
 */
import { literal, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.becomes-artifact-creature-for-good`: "target noncreature artifact you control becomes a 0/0 artifact creature" (CR 611.2a: no duration, so for as long as it stays on
 * the battlefield; 613.1d, 613.4b). Not read: another size, another card type, a duration, more than one target, "gains".
 */
export const EFFECT_BECOMES_ARTIFACT_CREATURE_FOR_GOOD = defineRule<Clauses>({
  id: 'effect.becomes-artifact-creature-for-good',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.4b (Interaction of Continuous Effects)',
  ],
  examples: ['target noncreature artifact you control becomes a 0/0 artifact creature'],
  rejects: [
    'target noncreature artifact you control becomes a 0/0 artifact creature until end of turn',
    'target noncreature artifact you control becomes a 4/4 artifact creature',
    'target noncreature artifact you control becomes a 0/0 creature',
    'target creature you control becomes a 0/0 artifact creature',
    'up to one target noncreature artifact you control becomes a 0/0 artifact creature',
  ],
  parse: single(
    'effect.becomes-artifact-creature-for-good',
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
        (n) =>
          n.det === 'target' &&
          !n.upTo &&
          !n.plural &&
          n.count === undefined &&
          n.filter.types?.join() === 'artifact' &&
          n.filter.notTypes?.includes('creature') === true,
      ),
      literal(' becomes a 0/0 artifact creature'),
    ),
    ([objects]) => ({ verb: 'becomeArtifactCreature', args: { objects } }),
  ),
});

/**
 * `effect.counters-on-became-creature`: "put four +1/+1 counters on each artifact that became a creature this way" (CR 608.2c, 122.6): the counters go on the objects the sentence
 * before changed. Not read: another counter, another noun, "a creature" said of something else.
 */
export const EFFECT_COUNTERS_ON_BECAME_CREATURE = defineRule<Clauses>({
  id: 'effect.counters-on-became-creature',
  family: 'effect',
  leading: ['put'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 122.6 (Counters)'],
  examples: ['put four +1/+1 counters on each artifact that became a creature this way'],
  rejects: [
    'put four +1/+1 counters on each artifact that became a creature',
    'put four charge counters on each artifact that became a creature this way',
    'put four +1/+1 counters on each creature that became an artifact this way',
  ],
  parse: single(
    'effect.counters-on-became-creature',
    sequence(
      literal('put '),
      family<IrAmount>('amount', { only: ['amount.number', 'amount.article'] }),
      literal(' +1/+1 counters on each artifact that became a creature this way'),
    ),
    ([, count]) => ({ verb: 'countersOnBecameCreature', args: { count } }),
  ),
});

export const TEN_MOM_EFFECT_RULES = [
  EFFECT_BECOMES_ARTIFACT_CREATURE_FOR_GOOD,
  EFFECT_COUNTERS_ON_BECAME_CREATURE,
];
