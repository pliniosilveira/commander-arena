/**
 * "Search target opponent's library for a creature card and put that card onto the battlefield under your control. Then that player shuffles." (CR 701.23a, 701.23b, 110.2a, 701.24): the
 * engine's `search` of the target player's library with `byController`: the controller of the effect makes the choice, the card found enters under their control, and the owner of the
 * library shuffles it.
 */
import type { CardType, Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const TYPES: readonly CardType[] = ['creature', 'artifact', 'enchantment', 'planeswalker', 'land'];

const SEARCH_TARGET_LIBRARY_PUT_BATTLEFIELD: Lowering<IrClause, Effects> = {
  head: 'searchTargetLibraryPutBattlefield',
  id: 'lower.search-target-library-put-battlefield',
  needs: ['effect:search', 'selector:target'],
  lower(clause, ctx) {
    const who = arg(clause, 'who');
    if (who?.kind !== 'noun' || who.det !== 'target') return failure(clause);
    const card = arg(clause, 'card');
    const type = card?.kind === 'noun' ? card.filter.types?.[0] : undefined;
    const known = TYPES.find((t) => t === type);
    if (known === undefined) return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    const effect: Effect = {
      kind: 'search',
      player: player.value,
      filter: { types: [known] },
      max: 1,
      byController: true,
      destinations: [{ zone: 'battlefield', count: 1 }],
      reveal: false,
      shuffle: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** Praetor's Grasp (CR 701.23a, 406.3): the engine's `search` with `byController` that exiles the card face down, so only the controller may look at it. */
const SEARCH_TARGET_LIBRARY_EXILE_FACE_DOWN: Lowering<IrClause, Effects> = {
  head: 'searchTargetLibraryExileFaceDown',
  id: 'lower.search-target-library-exile-face-down',
  needs: ['effect:search', 'selector:target'],
  lower(clause, ctx) {
    const who = arg(clause, 'who');
    if (who?.kind !== 'noun' || who.det !== 'target') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    const effect: Effect = {
      kind: 'search',
      player: player.value,
      filter: {},
      max: 1,
      byController: true,
      destinations: [{ zone: 'exile', unrevealed: true, count: 1 }],
      reveal: false,
      shuffle: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const SEARCH_OPPONENT_LIBRARY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SEARCH_TARGET_LIBRARY_PUT_BATTLEFIELD,
  SEARCH_TARGET_LIBRARY_EXILE_FACE_DOWN,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const SEARCH_OPPONENT_LIBRARY_NEEDS: readonly FeatureRef[] = [
  'effect:search',
  'selector:target',
];
