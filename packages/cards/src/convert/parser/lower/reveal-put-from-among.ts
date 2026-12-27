/**
 * Lowering of "Reveal the top seven cards of your library. Put all enchantment cards from among them into your hand and the rest on the bottom of your library in a random order"
 * (Marina Vendrell, Muxus, Goblin Grandee, Torsten, Founder of Benalia; CR 701.20a, 608.2c, 608.2d, 401.4): the engine's `lookAtTop` of a reveal (`revealAll`) that takes every card of
 * the kind (`take.all`) or any number of them (`take.any`) into the hand or onto the battlefield, the rest on the bottom in a random order.
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const REVEAL_PUT_FROM_AMONG_BOTTOM: Lowering<IrClause, Effects> = {
  head: 'revealPutFromAmongBottom',
  id: 'lower.reveal-put-from-among-bottom',
  needs: ['effect:lookAtTop', 'ability:lookTakeAll', 'ability:lookTakeAny'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const any = arg(clause, 'any')?.kind === 'flag';
    const battlefield = arg(clause, 'battlefield')?.kind === 'flag';
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: {
            filter: filter.value,
            max: 1,
            to: battlefield ? 'battlefield' : 'hand',
            ...(any ? { any: true as const } : { all: true as const }),
          },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_PUT_FROM_AMONG_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_PUT_FROM_AMONG_BOTTOM,
];
