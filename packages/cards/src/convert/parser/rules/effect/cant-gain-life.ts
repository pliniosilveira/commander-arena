/**
 * Effect rule for the one-shot "can't gain life" instruction (Atarka's Command, issue 895): "Your opponents can't gain life this turn." The lowering is in `lower/cant-gain-life.ts`;
 * the static form without a duration ("Your opponents can't gain life.") is `static.opponents-cant-gain-life`.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const OPPONENTS_CANT_GAIN_LIFE_THIS_TURN = 'effect.opponents-cant-gain-life-this-turn';

/**
 * `effect.opponents-cant-gain-life-this-turn`: "your opponents can't gain life this turn" (CR 119.7: a player who can't gain life gains none; CR 611.2a: the effect of a resolving
 * spell or ability lasts for the time it says, here until end of turn, and applies to the opponents the controller has as it resolves). The engine's `playerCantGainLife` for each
 * opponent until end of turn. Not read: "target opponent", "each opponent" and "players" (other groups), "you can't gain life", another duration, no duration (the static ability),
 * a second instruction joined to it.
 */
export const EFFECT_OPPONENTS_CANT_GAIN_LIFE_THIS_TURN = defineRule<Clauses>({
  id: OPPONENTS_CANT_GAIN_LIFE_THIS_TURN,
  family: 'effect',
  leading: ['your'],
  cites: ['CR 119.7 (Life)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    "your opponents can't gain life this turn",
    'your opponents can’t gain life this turn',
    "Your opponents can't gain life this turn",
  ],
  rejects: [
    "your opponents can't gain life",
    "your opponents can't gain life this game",
    "your opponents can't gain life until end of turn",
    "your opponents can't gain life this turn and you draw a card",
    "target opponent can't gain life this turn",
    "you can't gain life this turn",
    'your opponents can gain life this turn',
  ],
  parse: single(
    OPPONENTS_CANT_GAIN_LIFE_THIS_TURN,
    pattern(new RegExp(`your opponents can['’]t gain life this turn${BOUNDARY}`, 'iu')),
    () => ({ verb: 'opponentsCantGainLifeThisTurn', args: {} }),
  ),
});

export const CANT_GAIN_LIFE_EFFECT_RULES = [EFFECT_OPPONENTS_CANT_GAIN_LIFE_THIS_TURN].map(quietly);
