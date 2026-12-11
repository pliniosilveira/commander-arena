/**
 * The lowerings of `rules/effect/bard-misc.ts` (the Bard deck support issue, issue 937): the cards each player or opponent exiles from their library until their total mana value
 * reaches a number.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/** "Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 20 or greater." (CR 701.13, 202.3). */
const EXILE_UNTIL_TOTAL_MANA_VALUE: Lowering<IrClause, Effects> = {
  head: 'exileUntilTotalManaValue',
  id: 'lower.exile-until-total-mana-value',
  needs: ['effect:exileUntilFound'],
  lower(clause) {
    const total = arg(clause, 'total');
    if (total?.kind !== 'number' || !Number.isInteger(total.value) || total.value < 1) {
      return failure(clause);
    }
    const opponents = arg(clause, 'opponents');
    const effect: Effect = {
      kind: 'exileUntilFound',
      players: {
        kind: opponents?.kind === 'flag' && opponents.value ? 'eachOpponent' : 'eachPlayer',
      },
      filter: {},
      totalManaValue: total.value,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const BARD_MISC_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_UNTIL_TOTAL_MANA_VALUE,
];
