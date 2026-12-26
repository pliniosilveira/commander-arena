/**
 * Lowering of "Search your library and/or graveyard for up to five Doctor cards, reveal them, and put them into your hand. If you search your library this way, shuffle. If ~ was
 * kicked, put those cards onto the battlefield instead of putting them into your hand." (The Five Doctors, CR 701.23, 702.33b, 608.2c, 701.24).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause, IrDestinationList } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { SEARCH } from './effects-more';
import type { Lowering } from './types';

const SEARCH_IF_KICKED_BATTLEFIELD: Lowering<IrClause, Effects> = {
  head: 'searchIfKickedBattlefield',
  id: 'lower.search-if-kicked-battlefield',
  needs: [
    'effect:search',
    'effect:conditional',
    'effect:shuffle',
    'condition:kicked',
    'condition:thisWayAtLeast',
  ],
  lower(clause, ctx) {
    const destinations = arg(clause, 'destinations');
    if (ctx.owner !== 'spell' || destinations?.kind !== 'destinations') return failure(clause);
    const [hand, ...more] = destinations.items;
    if (hand?.zone !== 'hand' || more.length > 0) return failure(clause);
    const onto: IrDestinationList = { ...destinations, items: [{ ...hand, zone: 'battlefield' }] };
    const one = (where: IrDestinationList): Effect | undefined => {
      const searched = SEARCH.lower(
        { ...clause, verb: 'search', args: { ...clause.args, destinations: where } },
        ctx,
      );
      const [effect, ...rest] = searched.ok ? searched.value : [];
      return effect !== undefined && rest.length === 0 ? effect : undefined;
    };
    const intoHand = one(destinations);
    const ontoBattlefield = one(onto);
    if (intoHand?.kind !== 'search' || intoHand.zones?.includes('library') !== true) {
      return failure(clause);
    }
    if (ontoBattlefield === undefined) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: { kind: 'kicked' },
          effect: ontoBattlefield,
          else: intoHand,
        },
        {
          kind: 'conditional',
          condition: { kind: 'thisWayAtLeast', what: 'searched', count: 1 },
          effect: { kind: 'shuffle', player: { kind: 'you' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const SEARCH_KICKED_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SEARCH_IF_KICKED_BATTLEFIELD,
];
