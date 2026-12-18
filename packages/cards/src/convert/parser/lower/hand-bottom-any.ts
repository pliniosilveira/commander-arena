/**
 * Lowering of "Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one." (Valakut Awakening, CR 401.4, 608.2d, 121.1): the engine's
 * `putFromHandOnBottom` with `anyNumber`, then a `draw` of the number of cards put plus one.
 */
import type { IrClause } from '../ir/types';
import { amountArg, type Effects } from './clauses';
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

/**
 * "Put two cards from your hand both on top of your library or both on the bottom of your library" (Dream Cache, CR 401.4, 608.2d): the engine's `chooseOne` of the two places, each
 * the same number of cards of the controller's hand, which the controller arranges.
 */
const PUT_HAND_BOTH_TOP_OR_BOTTOM: Lowering<IrClause, Effects> = {
  head: 'putFromHandBothTopOrBottom',
  id: 'lower.put-hand-both-top-or-bottom',
  needs: [
    'effect:chooseOne',
    'effect:putFromHandOnTop',
    'effect:putFromHandOnBottom',
    'ability:putFromHandOnBottomCount',
  ],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'chooseOne',
          options: [
            {
              label: 'Both on top of your library',
              effect: { kind: 'putFromHandOnTop', count: count.value },
            },
            {
              label: 'Both on the bottom of your library',
              effect: { kind: 'putFromHandOnBottom', count: count.value },
            },
          ],
        },
      ],
      rule: clause.rule,
    };
  },
};

export const HAND_BOTTOM_ANY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_HAND_BOTTOM_ANY_DRAW_ONE_MORE,
  PUT_HAND_BOTH_TOP_OR_BOTTOM,
];
