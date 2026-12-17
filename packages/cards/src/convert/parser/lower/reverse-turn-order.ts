/**
 * Lowering of "Reverse the game's turn order." (Aeon Engine; CR 103.1 gives the default turn order, the card's rulings of 2019-08-23 the rest).
 */

import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { FeatureRef } from './features';
import type { Lowering } from './types';

/** "Reverse the game's turn order.": the engine's `reverseTurnOrder`, which takes no operand. */
export const REVERSE_TURN_ORDER: Lowering<IrClause, Effects> = {
  head: 'reverseTurnOrder',
  id: 'lower.reverse-turn-order',
  needs: ['effect:reverseTurnOrder'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'reverseTurnOrder' }], rule: clause.rule };
  },
};

/** Features the lowerings of this file can name, for the dimension test. */
export const REVERSE_TURN_ORDER_NEEDS: readonly FeatureRef[] = ['effect:reverseTurnOrder'];

export const REVERSE_TURN_ORDER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVERSE_TURN_ORDER,
];
