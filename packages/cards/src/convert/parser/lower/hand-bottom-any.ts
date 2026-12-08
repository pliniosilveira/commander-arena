/**
 * Lowering of "Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one." (Valakut Awakening, CR 401.4, 608.2d, 121.1): the engine's
 * `putFromHandOnBottom` with `anyNumber`, then a `draw` of the number of cards put plus one.
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const PUT_HAND_BOTTOM_ANY_DRAW_ONE_MORE: Lowering<IrClause, Effects> = {
  head: 'putHandBottomAnyDrawOneMore',
  id: 'lower.put-hand-bottom-any-draw-one-more',
  needs: [
    'effect:putFromHandOnBottom',
    'ability:putFromHandOnBottomAny',
    'effect:draw',
    'amount:movedCount',
  ],
  lower(clause) {
    return {
      ok: true,
      value: [
        { kind: 'putFromHandOnBottom', anyNumber: true },
        {
          kind: 'draw',
          player: { kind: 'you' },
          count: { kind: 'sum', of: [{ kind: 'movedCount' }, 1] },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const HAND_BOTTOM_ANY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_HAND_BOTTOM_ANY_DRAW_ONE_MORE,
];
