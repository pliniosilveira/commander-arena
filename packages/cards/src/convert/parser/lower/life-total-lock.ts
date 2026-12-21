/** Lowering of "Until end of turn, your life total can't change" (Flare of Fortitude; CR 611.2a, 119.7, 119.8). */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

/** The player's life total can't change until end of turn: the engine's `preventPlayerLifeTotalChange` with `untilEndOfTurn`. Only the controller ("your"). */
export const LIFE_TOTAL_LOCK: Lowering<IrClause, Effects> = {
  head: 'lifeTotalLock',
  id: 'lower.life-total-lock',
  needs: ['effect:preventPlayerLifeTotalChange'],
  takesDuration: true,
  lower(clause, ctx) {
    const named = arg(clause, 'player');
    if (named?.kind !== 'noun' || clause.duration?.scope !== 'untilEndOfTurn') {
      return failure(clause);
    }
    const blocked = missingFeatures(['effect:preventPlayerLifeTotalChange']);
    if (blocked.length > 0)
      return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
    const player = playerSelectorOf(named, ctx);
    if (!player.ok) return player;
    if (player.value.kind !== 'you') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'preventPlayerLifeTotalChange', player: player.value, duration: 'untilEndOfTurn' },
      ],
      rule: clause.rule,
    };
  },
};

export const LIFE_TOTAL_LOCK_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [LIFE_TOTAL_LOCK];
