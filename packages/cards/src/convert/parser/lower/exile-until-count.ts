/**
 * Lowering of "Exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield."
 * (Auspicious Starrix, CR 701.13, 107.3c, 608.2c, 110.2a): the engine's `exileUntilFound` of the controller's library with `count` and `onlyFound` (the cards found are what `moved` names),
 * then a `moveToZone` of them onto the battlefield under the controller's control.
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

export const EXILE_UNTIL_COUNT_PUT: Lowering<IrClause, Effects> = {
  head: 'exileUntilCountPut',
  id: 'lower.exile-until-count-put',
  needs: ['effect:exileUntilFound', 'effect:moveToZone', 'ability:exileUntilFoundCount'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const blocked = missingFeatures(['ability:exileUntilFoundCount']);
    if (blocked.length > 0) return failure(clause, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'exileUntilFound',
          players: { kind: 'you' },
          filter: filter.value,
          count: count.value,
          onlyFound: true,
        },
        { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield', controller: 'you' },
      ],
      rule: clause.rule,
    };
  },
};
