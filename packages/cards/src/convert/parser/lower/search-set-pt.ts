/**
 * Trench Gorger (CR 701.23b, 608.2c, 608.2d, 613.4b): "you may search your library for any number of land cards, exile them, then shuffle. If you do, ~ has base power and base
 * toughness each equal to the number of cards exiled this way." The engine's optional `search` of any number, then, if the library was searched, a `setPt` of this creature to `movedCount` (the
 * cards the search exiled), with no duration and fixed as the effect resolves. A search that finds nothing still happened: 0/0.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

export const SEARCH_EXILE_SET_PT: Lowering<IrClause, Effects> = {
  head: 'searchExileSetPt',
  id: 'lower.search-exile-set-pt',
  needs: [
    'effect:conditional',
    'effect:search',
    'effect:setPt',
    'selector:searchAnyNumber',
    'searchDestination:exile',
  ],
  lower(clause) {
    const type = arg(clause, 'type');
    if (
      type?.kind !== 'name' ||
      (type.name !== 'land' &&
        type.name !== 'creature' &&
        type.name !== 'artifact' &&
        type.name !== 'enchantment')
    ) {
      return failure(clause);
    }
    const effects: Effect[] = [
      {
        kind: 'search',
        player: { kind: 'you' },
        optional: true,
        filter: { types: [type.name] },
        max: 1,
        anyNumber: true,
        destinations: [{ zone: 'exile', count: 'rest' }],
        reveal: false,
        shuffle: true,
      },
      {
        kind: 'conditional',
        condition: { kind: 'thisWayAtLeast', what: 'searched', count: 1 },
        effect: {
          kind: 'setPt',
          objects: { kind: 'this' },
          power: { kind: 'movedCount' },
          toughness: { kind: 'movedCount' },
          duration: 'permanent',
        },
      },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};
