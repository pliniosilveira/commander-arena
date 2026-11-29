/**
 * Lowering of "Cloak the top card of your library." and "Its controller cloaks the top card of their library." (CR 701.58a): the engine's `manifest` with `cloak`, a face-down 2/2
 * creature with ward {2}, made by the player the clause names (you, when it names none).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

export const CLOAK: Lowering<IrClause, Effects> = {
  head: 'cloak',
  id: 'lower.cloak',
  needs: ['effect:manifest'],
  lower(clause, ctx) {
    const who = arg(clause, 'player');
    if (who === undefined) {
      return {
        ok: true,
        value: [{ kind: 'manifest', player: { kind: 'you' }, cloak: true }],
        rule: clause.rule,
      };
    }
    if (who.kind !== 'noun') return failure(clause);
    const player = playerSelectorOf(who, ctx);
    if (!player.ok) return player;
    return {
      ok: true,
      value: [{ kind: 'manifest', player: player.value, cloak: true }],
      rule: clause.rule,
    };
  },
};

export const CLOAK_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [CLOAK];
