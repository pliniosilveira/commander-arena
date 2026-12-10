/** Lowering of the one-shot "your opponents can't gain life this turn" (Atarka's Command, issue 895; CR 119.7, 611.2a). */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import { missingFeatures } from './features';
import type { Lowering } from './types';

/** "Your opponents can't gain life this turn": the engine's `playerCantGainLife` for each opponent, until end of turn. */
export const OPPONENTS_CANT_GAIN_LIFE_THIS_TURN: Lowering<IrClause, Effects> = {
  head: 'opponentsCantGainLifeThisTurn',
  id: 'lower.opponents-cant-gain-life-this-turn',
  needs: ['effect:playerCantGainLife'],
  lower(clause) {
    const blocked = missingFeatures(['effect:playerCantGainLife']);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    return {
      ok: true,
      value: [
        {
          kind: 'playerCantGainLife',
          player: { kind: 'eachOpponent' },
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const CANT_GAIN_LIFE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  OPPONENTS_CANT_GAIN_LIFE_THIS_TURN,
];
