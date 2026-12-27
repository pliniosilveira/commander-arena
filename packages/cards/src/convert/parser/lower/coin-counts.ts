/**
 * Lowerings of the coin tally (CR 705.2): the coins flipped by a text are counted as flips made, won, lost and heads, which the amounts `coinFlipsMade`, `coinFlipsWon`, `coinFlipsHeads`
 * and the condition `coinFlipsAllWon` read. A text that reads the tally before it flipped, or a chosen number before it chose one, is refused.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

/** "Flip a coin": the controller calls heads or tails as it resolves (the same `chooseOne` of `flipCoin`). */
const CALLED_FLIP: Effect = {
  kind: 'chooseOne',
  options: [
    { label: 'Heads', effect: { kind: 'coinFlip', call: 'heads' } },
    { label: 'Tails', effect: { kind: 'coinFlip', call: 'tails' } },
  ],
};

/** "Flip five coins" (Ral Zarek, CR 705.2): coins nobody calls, counted by their heads. The engine's `repeatWhile` of an uncalled `coinFlip`, a fixed number of times. */
export const FLIP_COINS_NO_CALL: Lowering<IrClause, Effects> = {
  head: 'flipCoinsNoCall',
  id: 'lower.flip-coins-no-call',
  needs: ['effect:coinFlip', 'effect:repeatWhile'],
  lower: (clause, ctx) => {
    const count = clause.args.count;
    if (count?.kind !== 'number') return failure(clause);
    ctx.coinTallied = true;
    return {
      ok: true,
      value: [{ kind: 'repeatWhile', effects: [{ kind: 'coinFlip' }], limit: count.value }],
      rule: clause.rule,
    };
  },
};

/** "Flip that many coins" (Yusri, CR 705.2, 608.2d): a called flip as many times as the number chosen before. */
export const FLIP_THAT_MANY_COINS: Lowering<IrClause, Effects> = {
  head: 'flipThatManyCoins',
  id: 'lower.flip-that-many-coins',
  needs: ['effect:chooseOne', 'effect:coinFlip', 'effect:repeatWhile', 'amount:chosenNumber'],
  lower: (clause, ctx) => {
    if (!ctx.numberChosen) return failure(clause);
    ctx.flipped = true;
    ctx.flippedByOther = false;
    ctx.coinTallied = true;
    return {
      ok: true,
      value: [{ kind: 'repeatWhile', effects: [CALLED_FLIP], limit: { kind: 'chosenNumber' } }],
      rule: clause.rule,
    };
  },
};

/** "Flip a coin that many times or until you lose a flip, whichever comes first" (Squee's Revenge, CR 705.2). */
export const FLIP_THAT_MANY_TIMES_OR_LOSE: Lowering<IrClause, Effects> = {
  head: 'flipThatManyTimesOrLose',
  id: 'lower.flip-that-many-times-or-lose',
  needs: [
    'effect:chooseOne',
    'effect:coinFlip',
    'effect:repeatWhile',
    'amount:chosenNumber',
    'condition:coinFlipWon',
  ],
  lower: (clause, ctx) => {
    if (!ctx.numberChosen) return failure(clause);
    ctx.flipped = true;
    ctx.flippedByOther = false;
    ctx.coinTallied = true;
    return {
      ok: true,
      value: [
        {
          kind: 'repeatWhile',
          effects: [CALLED_FLIP],
          condition: { kind: 'coinFlipWon' },
          limit: { kind: 'chosenNumber' },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Take an extra turn after this one for each coin that comes up heads" (Ral Zarek, CR 500.7, 705.2). */
export const EXTRA_TURN_PER_HEADS: Lowering<IrClause, Effects> = {
  head: 'extraTurnPerHeads',
  id: 'lower.extra-turn-per-heads',
  needs: ['effect:extraTurn', 'amount:coinFlipsHeads'],
  lower: (clause, ctx) => {
    if (!ctx.coinTallied) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'extraTurn', player: { kind: 'you' }, count: { kind: 'coinFlipsHeads' } }],
      rule: clause.rule,
    };
  },
};

/** "Take an extra turn after this one. At the beginning of that turn's end step, you lose the game." (Final Fortune, CR 500.7, 603.7, 104.3e). */
export const EXTRA_TURN_THEN_LOSE: Lowering<IrClause, Effects> = {
  head: 'extraTurnThenLose',
  id: 'lower.extra-turn-then-lose',
  needs: ['effect:extraTurn', 'effect:loseGame', 'ability:extraTurnAtEndStep'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'extraTurn',
        player: { kind: 'you' },
        atEndStep: { kind: 'loseGame', player: { kind: 'you' } },
      },
    ],
    rule: clause.rule,
  }),
};

/** "Draw two cards for each flip" (Squee's Revenge, CR 121.1, 705.2). */
export const DRAW_TWO_PER_FLIP: Lowering<IrClause, Effects> = {
  head: 'drawTwoPerFlip',
  id: 'lower.draw-two-per-flip',
  needs: ['effect:draw', 'amount:coinFlipsMade', 'amount:multiple'],
  lower: (clause, ctx) => {
    if (!ctx.coinTallied) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'draw',
          player: { kind: 'you' },
          count: { kind: 'multiple', factor: 2, of: { kind: 'coinFlipsMade' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "For each flip you win, draw a card" (Yusri, CR 121.1, 705.2). */
export const DRAW_PER_FLIP_WON: Lowering<IrClause, Effects> = {
  head: 'drawPerFlipWon',
  id: 'lower.draw-per-flip-won',
  needs: ['effect:draw', 'amount:coinFlipsWon'],
  lower: (clause, ctx) => {
    if (!ctx.coinTallied) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'draw', player: { kind: 'you' }, count: { kind: 'coinFlipsWon' } }],
      rule: clause.rule,
    };
  },
};

/** "For each flip you lose, ~ deals 2 damage to you" (Yusri, CR 120.3, 705.2): one event of twice the flips lost. */
export const DAMAGE_PER_FLIP_LOST: Lowering<IrClause, Effects> = {
  head: 'damagePerFlipLost',
  id: 'lower.damage-per-flip-lost',
  needs: ['effect:dealDamage', 'amount:coinFlipsLost', 'amount:multiple'],
  lower: (clause, ctx) => {
    if (!ctx.coinTallied) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'dealDamage',
          amount: { kind: 'multiple', factor: 2, of: { kind: 'coinFlipsLost' } },
          to: { kind: 'you' },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "You may cast spells from your hand this turn without paying their mana costs" (Yusri, CR 118.9, 611.2a). */
export const MAY_CAST_HAND_FREE: Lowering<IrClause, Effects> = {
  head: 'mayCastHandFree',
  id: 'lower.may-cast-hand-free',
  // "You may" is the sentence's own offer and the permission is optional anyway (nobody has to cast).
  acceptsOptional: true,
  takesDuration: true,
  needs: ['effect:mayCastHandFree', 'duration:untilEndOfTurn'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'mayCastHandFree', duration: 'untilEndOfTurn' }],
    rule: clause.rule,
  }),
};

/** "Flip a coin until you lose a flip or choose to stop flipping" (Fiery Gambit, CR 705.2). */
export const FLIP_UNTIL_LOSE_OR_STOP: Lowering<IrClause, Effects> = {
  head: 'flipUntilLoseOrStop',
  id: 'lower.flip-until-lose-or-stop',
  needs: [
    'effect:chooseOne',
    'effect:coinFlip',
    'effect:repeatWhile',
    'effect:playersMay',
    'condition:coinFlipWon',
  ],
  lower: (clause, ctx) => {
    ctx.flipped = true;
    ctx.flippedByOther = false;
    ctx.coinTallied = true;
    return {
      ok: true,
      value: [
        {
          kind: 'repeatWhile',
          effects: [CALLED_FLIP],
          condition: { kind: 'coinFlipWon' },
          mayStop: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "If you lose a flip, ~ has no effect" (Fiery Gambit, CR 705.2): what comes after it in the text runs only when the last flip was not lost. */
export const NO_EFFECT_AFTER_FLIP_LOSS: Lowering<IrClause, Effects> = {
  head: 'noEffectAfterFlipLoss',
  id: 'lower.no-effect-after-flip-loss',
  needs: ['effect:conditional', 'condition:coinFlipWon'],
  lower: (clause, ctx) => {
    if (!ctx.coinTallied) return failure(clause);
    ctx.noEffectOnLoss = true;
    return { ok: true, value: [], rule: clause.rule };
  },
};

export const COIN_COUNT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  FLIP_COINS_NO_CALL,
  FLIP_THAT_MANY_COINS,
  FLIP_THAT_MANY_TIMES_OR_LOSE,
  EXTRA_TURN_PER_HEADS,
  EXTRA_TURN_THEN_LOSE,
  DRAW_TWO_PER_FLIP,
  DRAW_PER_FLIP_WON,
  DAMAGE_PER_FLIP_LOST,
  MAY_CAST_HAND_FREE,
  FLIP_UNTIL_LOSE_OR_STOP,
  NO_EFFECT_AFTER_FLIP_LOSS,
];
