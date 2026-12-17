/**
 * Lowering of issue 1052's Settle the Wreckage (CR 115.1, 701.13, 701.23, 608.2d, 608.2c): "Exile all attacking creatures target player controls. That player may search their library for that
 * many basic land cards, put those cards onto the battlefield tapped, then shuffle." The engine's `exile` of the group the target player controls, then an optional `search` by that same target
 * player for basic land cards whose `maxAmount` is `thisWay` `exiledCreaturesLeft` (every creature the exile moved off the battlefield, the 2017-09-29 ruling), put onto the battlefield tapped,
 * then a shuffle. Same contract as effects.ts: it declares the engine features it needs.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectSelectorOf, playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const EXILE_GROUP_THAT_PLAYER_SEARCHES_THAT_MANY: Lowering<IrClause, Effects> = {
  head: 'exileGroupThatPlayerSearchesThatMany',
  id: 'lower.exile-group-that-player-searches-that-many',
  needs: [
    'effect:exile',
    'effect:search',
    'amount:thisWay',
    'searchDestination:battlefield',
    'selector:controllerRef',
  ],
  lower(clause, ctx) {
    const noun = operand(clause, 'objects');
    if (noun?.kind !== 'noun') return failure(clause);
    const owner = noun.filter.controller;
    if (owner === undefined || typeof owner !== 'object' || !('noun' in owner)) {
      return failure(clause);
    }
    const objects = objectSelectorOf(noun, ctx, {});
    if (!objects.ok) return objects;
    const player = playerSelectorOf(owner.noun, ctx);
    if (!player.ok) return player;
    if (player.value.kind !== 'target') return failure(clause);
    const search: Effect = {
      kind: 'search',
      player: player.value,
      optional: true,
      filter: { types: ['land'], supertypes: ['basic'] },
      max: 1,
      maxAmount: { kind: 'thisWay', what: 'exiledCreaturesLeft' },
      destinations: [{ zone: 'battlefield', tapped: true, count: 'rest' }],
      reveal: false,
      shuffle: true,
    };
    return {
      ok: true,
      value: [{ kind: 'exile', objects: objects.value }, search],
      rule: clause.rule,
    };
  },
};

export const EXILE_GROUP_SEARCH_THAT_MANY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_GROUP_THAT_PLAYER_SEARCHES_THAT_MANY,
];
