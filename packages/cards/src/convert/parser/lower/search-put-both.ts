/**
 * The lowering of the search whose card enters with the card exiled before it (`effect.search-put-both`).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "..., then search your library for a basic land card. Put both cards onto the battlefield under your control, then shuffle." (CR 701.23, 603.6a, 110.2a, 701.24): the engine's `search`
 * with `withMoved`, after an exile of one card ("both" are that card and the card found).
 */
const SEARCH_PUT_BOTH: Lowering<IrClause, Effects> = {
  head: 'searchPutBoth',
  id: 'lower.search-put-both',
  needs: ['effect:search', 'selector:searchWithMoved', 'searchDestination:battlefield'],
  lower(clause, ctx) {
    const cards = arg(clause, 'cards');
    if (cards?.kind !== 'noun' || cards.count !== undefined) return failure(clause);
    // "Both cards" are the one an exile before this took and the one found.
    if (ctx.lastEffectKind !== 'exile') return failure(clause);
    const { sharedLandType, anyNumberTotalManaValue, anyNumber, manaValueAtMostX, ...single } =
      cards.filter;
    if (
      sharedLandType !== undefined ||
      anyNumberTotalManaValue !== undefined ||
      anyNumber !== undefined ||
      manaValueAtMostX !== undefined
    ) {
      return failure(clause);
    }
    const filter = lowerFilter({ ...cards, filter: withoutZone(single) });
    if (!filter.ok) return filter;
    ctx.didSearch = true;
    const effect: Effect = {
      kind: 'search',
      player: { kind: 'you' },
      filter: filter.value,
      max: 1,
      withMoved: true,
      destinations: [{ zone: 'battlefield', count: 1 }],
      reveal: false,
      shuffle: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const SEARCH_PUT_BOTH_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [SEARCH_PUT_BOTH];
