/**
 * "Repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's mana value. If they do, exile that
 * card. Otherwise, put it into your hand." (CR 701.20a, 119.4, 101.4): the engine's `revealTopPayLife` of each opponent.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { FeatureRef } from './features';
import type { Lowering } from './types';

export const REVEAL_TOP_PAY_LIFE: Lowering<IrClause, Effects> = {
  head: 'revealTopPayLife',
  id: 'lower.reveal-top-pay-life',
  needs: ['effect:revealTopPayLife'],
  lower(clause) {
    const effect: Effect = { kind: 'revealTopPayLife', players: { kind: 'eachOpponent' } };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const REVEAL_PAY_LIFE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_TOP_PAY_LIFE,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const REVEAL_PAY_LIFE_NEEDS: readonly FeatureRef[] = ['effect:revealTopPayLife'];
