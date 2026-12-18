/**
 * Noun rules of the soulbond cards (D-286): the two creatures of a pair.
 */
import { map, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';

/**
 * `noun.paired-creatures`: "each of those creatures" (CR 702.95b: abilities of a creature that is paired may refer to the creature it is paired with), the subject of
 * "As long as ~ is paired with another creature, each of those creatures has ...": the permanent itself and the creature it is paired with. The engine's static subject
 * `pair`. The verb is singular, as the words of "each" are ("has", "gets"). Not read here: "both creatures" (`noun.both-paired-creatures`); not read: "those creatures" and "each of those" alone (other nouns), "each of
 * those creatures you control", "each other creature", and the words as the target of an effect, where no permanent is paired (the one exception is the counters of "Tap all creatures ..., then put a stun counter on each of those creatures": the binding pass reads the words as the group before).
 */
export const NOUN_PAIRED_CREATURES = defineRule<IrNoun>({
  id: 'noun.paired-creatures',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 702.95b (Soulbond)', 'CR 611.3a (Continuous Effects)'],
  examples: ['each of those creatures', 'Each of those creatures'],
  rejects: [
    'each of those',
    'each of those creatures.',
    'each of those creatures you control',
    'each of these creatures',
    'each of the creatures',
    'each of those creature',
    'both of those creatures',
    'those creatures',
    'each creature',
    'each of those other creatures',
  ],
  parse: node<string, IrNoun>(
    'noun.paired-creatures',
    map(pattern(/each of those creatures(?![\p{L}\p{N}])(?! you control)/iu), (m) => m[0]),
    (raw) => ({
      kind: 'noun',
      det: 'pair',
      filter: { raw },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

/**
 * `noun.both-paired-creatures`: "both creatures" (CR 702.95b), the subject of "As long as ~ is paired with another creature, both creatures have flying." (Wingcrafter): the same two
 * creatures as "each of those creatures", said in the plural ("have", "get"). The lowering reads it only with the `paired` condition, as it does `noun.paired-creatures`. Not read:
 * "both creatures you control", "both of those creatures", "both other creatures", "both creature".
 */
export const NOUN_BOTH_PAIRED_CREATURES = defineRule<IrNoun>({
  id: 'noun.both-paired-creatures',
  family: 'noun',
  leading: ['both'],
  cites: ['CR 702.95b (Soulbond)', 'CR 611.3a (Continuous Effects)'],
  examples: ['both creatures', 'Both creatures'],
  rejects: [
    'both creatures you control',
    'both of those creatures',
    'both other creatures',
    'both creature',
    'both',
    'each of those creatures',
  ],
  parse: node<string, IrNoun>(
    'noun.both-paired-creatures',
    map(pattern(/both creatures(?![\p{L}\p{N}])(?! you control)/iu), (m) => m[0]),
    (raw) => ({
      kind: 'noun',
      det: 'pair',
      filter: { raw },
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

export const PAIR_NOUN_RULES = [NOUN_PAIRED_CREATURES, NOUN_BOTH_PAIRED_CREATURES];
