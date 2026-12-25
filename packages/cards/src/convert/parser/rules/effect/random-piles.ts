/**
 * "Starting with you, each player separates all permanents they control into three piles. Then each player chooses one of their piles at random and sacrifices those permanents."
 * (Whims of the Fates; CR 700.3, 701.21): the two sentences are one instruction, kept together by `segment.ts` ("(Piles can be empty.)" is reminder text).
 */
import { literal } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

/** `effect.separate-piles-sacrifice-random`: the engine's `sacrificeRandomPile` with three piles. Not read: one sentence, another count, another player, a pile chosen by someone. */
export const EFFECT_SEPARATE_PILES_SACRIFICE_RANDOM = defineRule<Clauses>({
  id: 'effect.separate-piles-sacrifice-random',
  family: 'effect',
  leading: ['starting'],
  cites: ['CR 700.3 (General)', 'CR 701.21 (Sacrifice)', 'CR 101.4 (The Magic Golden Rules)'],
  examples: [
    'Starting with you, each player separates all permanents they control into three piles. Then each player chooses one of their piles at random and sacrifices those permanents',
  ],
  rejects: [
    'starting with you, each player separates all permanents they control into three piles',
    'then each player chooses one of their piles at random and sacrifices those permanents',
    'starting with you, each player separates all creatures they control into three piles. then each player chooses one of their piles at random and sacrifices those permanents',
    'starting with you, each player separates all permanents they control into two piles. then each player chooses one of their piles at random and sacrifices those permanents',
    'starting with you, each player separates all permanents they control into three piles. then you choose one of their piles and they sacrifice those permanents',
    'starting with you, each player separates all permanents they control into three piles. then each player chooses one of their piles at random and exiles those permanents',
  ],
  parse: single(
    'effect.separate-piles-sacrifice-random',
    literal(
      'starting with you, each player separates all permanents they control into three piles. then each player chooses one of their piles at random and sacrifices those permanents',
    ),
    () => ({ verb: 'sacrificeRandomPile', args: {} }),
  ),
});

export const RANDOM_PILES_EFFECT_RULES = [EFFECT_SEPARATE_PILES_SACRIFICE_RANDOM];
