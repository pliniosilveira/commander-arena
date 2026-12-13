/**
 * Noun rule of Explosion of Riches and Knight Rampager: "target opponent chosen at random [from among your opponents]" (CR 115.1, 603.3d).
 */
import { map, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY } from './phrases';

const ID = 'noun.target-opponent-at-random';

/**
 * `noun.target-opponent-at-random`: "target opponent chosen at random [from among your opponents]" (CR 115.1, 603.3d; Explosion of Riches, ruling 2020-11-10; Knight Rampager leaves out the group, as every opponent is in it): one target opponent that nobody
 * chooses; the engine draws it from the seeded generator as the ability goes on the stack, among the opponents who can be targeted (`TargetSpec.random`). Not read: another player word
 * ("target player"), another group ("from among all players", "from among your teammates"), no "target", a plural, a number of targets.
 */
export const NOUN_TARGET_OPPONENT_AT_RANDOM = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 115.1 (Targets)', 'CR 603.3d (Triggered Abilities)', 'CR 102.2 (Players)'],
  examples: [
    'target opponent chosen at random from among your opponents',
    'target opponent chosen at random',
  ],
  rejects: [
    'target player chosen at random from among your opponents',
    'target opponent chosen at random from among all players',
    'target opponents chosen at random from among your opponents',
    'an opponent chosen at random from among your opponents',
    'target opponent chosen at random from among your opponents and you',
    'up to one target opponent chosen at random from among your opponents',
  ],
  parse: node<string, IrNoun>(
    ID,
    map(
      pattern(
        new RegExp(
          `target opponent chosen at random(?: from among your opponents)?${BOUNDARY}`,
          'iu',
        ),
      ),
      (m) => m[0],
    ),
    (raw) => ({
      kind: 'noun',
      det: 'target',
      filter: { player: 'opponent', raw },
      upTo: false,
      plural: false,
      other: false,
      randomTarget: true,
    }),
  ),
});

export const RANDOM_OPPONENT_NOUN_RULES = [NOUN_TARGET_OPPONENT_AT_RANDOM];
