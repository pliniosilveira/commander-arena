/**
 * Lowering of Dimir Charm (issue 1014): "Look at the top three cards of target player's library. Put one back and the rest into that player's graveyard." The engine's `lookAtTop` of
 * the library of the target player: one card stays on top unrevealed (CR 401.2), the rest go to their owner's graveyard, the owner of the library (CR 404.1).
 */
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const LOOK_PUT_ONE_BACK: Lowering<IrClause, Effects> = {
  head: 'lookPutOneBack',
  id: 'lower.look-put-one-back',
  needs: ['effect:lookAtTop', 'ability:lookTakeFromPlayer', 'ability:lookTakePutBack'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const owner = arg(clause, 'from');
    if (owner?.kind !== 'noun') return failure(clause);
    const from = playerSelectorOf(owner, ctx);
    if (!from.ok) return from;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          from: from.value,
          take: { filter: {}, max: 1, min: 1, hidden: true, to: 'top' },
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const LOOK_PUT_BACK_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [LOOK_PUT_ONE_BACK];
