/**
 * "Target opponent whose turn it is puts target creature card from your graveyard onto the battlefield under their control." (CR 115.1, 110.2a, 400.7): the engine's `moveToZone` of the
 * card the second target names, with `controlledBy` the player the first target names. The player is declared before the card, so the player is the first target.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure } from './clauses';
import type { FeatureRef } from './features';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const TARGET_PLAYER_PUTS: Lowering<IrClause, Effects> = {
  head: 'targetPlayerPutsOntoBattlefield',
  id: 'lower.target-player-puts-onto-battlefield',
  needs: ['effect:moveToZone', 'ability:moveControlledBy', 'selector:target'],
  lower(clause, ctx) {
    const who = arg(clause, 'who');
    if (who?.kind !== 'noun' || who.filter.player !== 'opponentWhoseTurn') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'target') return failure(clause);
    return eachObject(
      clause,
      ctx,
      (selector): Effect => ({
        kind: 'moveToZone',
        objects: selector,
        to: 'battlefield',
        controlledBy: player.value,
      }),
      'objects',
    );
  },
};

export const PLAYER_PUTS_GRAVEYARD_CARD_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  TARGET_PLAYER_PUTS,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const PLAYER_PUTS_GRAVEYARD_CARD_NEEDS: readonly FeatureRef[] = [
  'effect:moveToZone',
  'ability:moveControlledBy',
  'selector:target',
];
