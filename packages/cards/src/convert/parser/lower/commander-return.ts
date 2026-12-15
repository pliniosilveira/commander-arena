/**
 * The lowering of "Target player returns each commander they control from the battlefield to the command zone." (Leadership Vacuum, issue 249; CR 903.9, 115.1, 400.3).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * The engine's `moveToZone` to the command zone of every commander on the battlefield controlled by the player the noun names (a target), as the effect resolves.
 */
export const PLAYER_RETURNS_COMMANDERS: Lowering<IrClause, Effects> = {
  head: 'playerReturnsCommanders',
  id: 'lower.player-returns-commanders',
  needs: ['effect:moveToZone', 'selector:commander', 'selector:target'],
  lower(clause, ctx) {
    const owner = arg(clause, 'player');
    if (owner?.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(owner, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', commander: true, controlledBy: player.value },
          },
          to: 'command',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const COMMANDER_RETURN_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PLAYER_RETURNS_COMMANDERS,
];
