/**
 * Lowering of Canoptek Wraith (issue 162): "Choose a land you control. Then search your library for up to two basic land cards which have the same name as the chosen land, put them
 * onto the battlefield tapped, then shuffle." The engine's `chooseObjects` of one land the controller controls (CR 608.2d), then a `search` of basic land cards with `sameNameAs` that
 * choice (CR 201.2, 701.23), onto the battlefield tapped, shuffling after (CR 701.24).
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const CHOOSE_LAND_SEARCH_SAME_NAME: Lowering<IrClause, Effects> = {
  head: 'chooseLandSearchSameName',
  id: 'lower.choose-land-search-same-name',
  needs: ['effect:chooseObjects', 'effect:search', 'selector:searchSameNameAs'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'chooseObjects',
        id: 'chosen-land',
        filter: { types: ['land'], controller: 'you' },
        count: 1,
        exactly: true,
      },
      {
        kind: 'search',
        player: { kind: 'you' },
        filter: { types: ['land'], supertypes: ['basic'] },
        max: 2,
        sameNameAs: { kind: 'chosen', id: 'chosen-land' },
        destinations: [{ zone: 'battlefield', tapped: true, count: 2 }],
        reveal: false,
        shuffle: true,
      },
    ],
    rule: clause.rule,
  }),
};

export const CHOOSE_LAND_SEARCH_SAME_NAME_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_LAND_SEARCH_SAME_NAME,
];
