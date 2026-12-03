/**
 * Lowering of "Defending player exiles two permanents they control." (Bane of Bala Ged, issue 130; CR 508.5, 608.2d, 406.1): the engine's `moveToZone` to exile of a `choose` made by the
 * defending player among the permanents they control. Read only in the triggered ability of an attacking creature (`ctx.selfAttackTrigger`: the source is the attacker, so the defending
 * player is the one it attacks).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const DEFENDING_PLAYER_EXILES: Lowering<IrClause, Effects> = {
  head: 'defendingPlayerExiles',
  id: 'lower.defending-player-exiles',
  needs: ['effect:moveToZone', 'selector:choose', 'selector:defendingPlayer'],
  lower(clause, ctx) {
    const count = arg(clause, 'count');
    if (count?.kind !== 'number' || !ctx.selfAttackTrigger) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'battlefield', controller: 'you' },
            count: count.value,
          },
          player: { kind: 'defendingPlayer' },
          to: 'exile',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const DEFENDING_EXILES_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DEFENDING_PLAYER_EXILES,
];
