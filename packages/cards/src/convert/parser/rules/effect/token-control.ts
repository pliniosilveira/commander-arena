/**
 * Effect rules of the tokens' controller (Quantum Quandrix deck, issue 188).
 *
 * - `effect.opponent-tokens-created-under-your-control`: "Each token that would be created under an opponent's control this turn is created under your control instead." (Crafty Cutpurse;
 *   CR 614.1a, 111.2, 611.2a): the engine's `redirectOpponentTokens`. Not read: another duration, "each creature token", "a player's", "your opponents'", "this game", no "instead".
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

export const EFFECT_OPPONENT_TOKENS_UNDER_YOUR_CONTROL = defineRule<Clauses>({
  id: 'effect.opponent-tokens-created-under-your-control',
  family: 'effect',
  leading: ['each'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 111.2 (Tokens)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    "each token that would be created under an opponent's control this turn is created under your control instead",
    'Each token that would be created under an opponent’s control this turn is created under your control instead',
  ],
  rejects: [
    "each token that would be created under an opponent's control this turn is created under your control",
    "each token that would be created under an opponent's control is created under your control instead",
    "each token that would be created under an opponent's control until your next turn is created under your control instead",
    "each creature token that would be created under an opponent's control this turn is created under your control instead",
    "each token that would be created under your opponents' control this turn is created under your control instead",
    "each token that would be created under a player's control this turn is created under your control instead",
    "each token that would be created under an opponent's control this turn is created under your control instead and you draw a card",
    "each token that would be created under an opponent's control this turn is created under an opponent's control instead",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each token that would be created under an opponent['’]s control this turn is created under your control instead(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          'effect.opponent-tokens-created-under-your-control',
          'redirectOpponentTokensThisTurn',
          {},
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const TOKEN_CONTROL_EFFECT_RULES = [EFFECT_OPPONENT_TOKENS_UNDER_YOUR_CONTROL];
