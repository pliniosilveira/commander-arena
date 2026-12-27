/**
 * "Choose target player and another target player. The first player controls the second player during the second player's next turn, and the second player controls the first player
 * during the first player's next turn." (Cruel Entertainment; CR 723.1, 115.3): the two sentences are one instruction, kept together by `segment.ts`.
 */
import { literal, pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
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

const CONTROL_THEN_TURN =
  "you gain control of target opponent during that player's next turn. after that turn, that player takes an extra turn";

/**
 * `effect.control-opponent-then-extra-turn`: "you gain control of target opponent during that player's next turn. After that turn, that player takes an extra turn." (Emrakul, the
 * Promised End; CR 723.1, 500.7): the engine's `controlNextTurn` with `thenExtraTurn`. The two sentences are kept together by `segment.ts`. Not read: "target player", one sentence alone,
 * "you control target opponent".
 */
export const EFFECT_CONTROL_OPPONENT_THEN_EXTRA_TURN = defineRule<Clauses>({
  id: 'effect.control-opponent-then-extra-turn',
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 723.1 (Controlling Another Player)',
    'CR 500.7 (Turn Structure)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    "you gain control of target opponent during that player's next turn. after that turn, that player takes an extra turn",
    'You gain control of target opponent during that player’s next turn. After that turn, that player takes an extra turn',
  ],
  rejects: [
    "you gain control of target opponent during that player's next turn",
    "you gain control of target player during that player's next turn. after that turn, that player takes an extra turn",
    "you gain control of target opponent during that player's next turn. after that turn, you take an extra turn",
  ],
  parse: single(
    'effect.control-opponent-then-extra-turn',
    spanned(
      pattern(new RegExp(`${CONTROL_THEN_TURN.replaceAll("'", "['’]")}(?![\\p{L}\\p{N}])`, 'iu')),
    ),
    () => ({ verb: 'controlOpponentThenExtraTurn', args: {} }),
  ),
});

export const TURN_CONTROL_EFFECT_RULES = [
  EFFECT_CONTROL_OPPONENT_THEN_EXTRA_TURN,
  EFFECT_MUTUAL_TURN_CONTROL,
];
