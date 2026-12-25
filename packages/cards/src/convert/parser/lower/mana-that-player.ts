/**
 * Lowering of "that player adds {C} for each artifact they control" (Blinkmoth Urn; CR 106.4, 603.2, 608.2c): the mana goes into the pool of the player the trigger is about, once for
 * each of a count read as the ability resolves. A triggered ability that uses the stack, so the engine's `addMana` with a `player` and a `times`, not a mana ability.
 */
import type { Effect, ManaColor } from '@commander-arena/engine';
import type { IrClause, IrNoun } from '../ir/types';
import { amountArg, type Effects, failure, operand } from './clauses';
import { playerSelectorOf } from './nouns';
import type { Lowering } from './types';

const PLAYER_ADDS_MANA_FOR_EACH: Lowering<IrClause, Effects> = {
  head: 'playerAddsManaForEach',
  id: 'lower.player-adds-mana-for-each',
  needs: ['effect:addMana'],
  lower: (clause, ctx) => {
    const who = operand(clause, 'player');
    const spec = clause.args.mana;
    if (who === undefined || who.kind !== 'noun' || spec?.kind !== 'manaSpec') {
      return failure(clause);
    }
    if (spec.what.kind !== 'symbols' || clause.optional) return failure(clause);
    const player = playerSelectorOf(who as IrNoun, ctx);
    if (!player.ok) return player;
    // Only the player of the trigger: no other selector is read here.
    if (player.value.kind !== 'triggerPlayer') return failure(clause);
    // Magus of the Vineyard: no count, the mana once.
    const times = clause.args.times === undefined ? undefined : amountArg(clause, 'times', ctx);
    if (times !== undefined && !times.ok) return times;
    const effect: Effect = {
      kind: 'addMana',
      mana: {
        kind: 'fixed',
        mana: spec.what.symbols as ManaColor[],
        ...(times === undefined ? {} : { times: times.value }),
      },
      player: player.value,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const MANA_THAT_PLAYER_LOWERINGS = [PLAYER_ADDS_MANA_FOR_EACH];
