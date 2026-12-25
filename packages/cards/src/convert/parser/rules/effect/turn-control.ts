/**
 * "Choose target player and another target player. The first player controls the second player during the second player's next turn, and the second player controls the first player
 * during the first player's next turn." (Cruel Entertainment; CR 723.1, 115.3): the two sentences are one instruction, kept together by `segment.ts`.
 */
import { literal } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const TEXT =
  "choose target player and another target player. the first player controls the second player during the second player's next turn, and the second player controls the first player during the first player's next turn";

/**
 * `effect.mutual-turn-control`: the engine's two `controlNextTurn`, each of the two target players controlling the other. Not read: one sentence of the two, one direction only, "target
 * opponent", another duration than the next turn, "you control target player during that player's next turn" (the engine runs it, no rule reads it).
 */
export const EFFECT_MUTUAL_TURN_CONTROL = defineRule<Clauses>({
  id: 'effect.mutual-turn-control',
  family: 'effect',
  leading: ['choose'],
  cites: ['CR 723.1 (Controlling Another Player)', 'CR 115.3 (Targets)'],
  examples: [
    "Choose target player and another target player. The first player controls the second player during the second player's next turn, and the second player controls the first player during the first player's next turn",
  ],
  rejects: [
    'choose target player and another target player',
    "choose target player and another target player. the first player controls the second player during the second player's next turn",
    "choose target opponent and another target player. the first player controls the second player during the second player's next turn, and the second player controls the first player during the first player's next turn",
    "choose target player and target player. the first player controls the second player during the second player's next turn, and the second player controls the first player during the first player's next turn",
    "choose target player and another target player. the first player controls the second player during the second player's next turn, and the second player controls the first player during the second player's next turn",
    "choose target player and another target player. the first player controls the second player until end of turn, and the second player controls the first player during the first player's next turn",
    "you control target player during that player's next turn",
  ],
  parse: single('effect.mutual-turn-control', literal(TEXT), () => ({
    verb: 'mutualTurnControl',
    args: {},
  })),
});

export const TURN_CONTROL_EFFECT_RULES = [EFFECT_MUTUAL_TURN_CONTROL];
