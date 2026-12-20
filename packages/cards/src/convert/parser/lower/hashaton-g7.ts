/**
 * Lowering of group 7 of the Hashaton deck (issue 31, D-356 to D-1139): "there is an additional beginning phase after this phase".
 */
import { type IrClause, isIrAmount } from '../ir/types';
import { lowerAmount } from './amounts';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

/** "There is an additional beginning phase after this phase" (CR 500.8): the engine's `extraBeginningPhase`, in an ability of the postcombat main phase only (`validateCard`). */
export const EXTRA_BEGINNING_PHASE: Lowering<IrClause, Effects> = {
  head: 'extraBeginningPhase',
  id: 'lower.extra-beginning-phase',
  needs: ['effect:extraBeginningPhase'],
  lower: (clause) => ({ ok: true, value: [{ kind: 'extraBeginningPhase' }], rule: clause.rule }),
};

/**
 * "You get that many additional upkeep steps after this phase" (Obeka, CR 500.10, 500.11): the engine's `extraBeginningPhase` with `upkeepOnly`, as many as the amount says ("that many" of a
 * combat damage trigger is the damage, `triggerDamage`); one with no amount. The engine runs it only in a triggered ability of combat damage (`validateCard`).
 */
export const EXTRA_UPKEEP_STEPS: Lowering<IrClause, Effects> = {
  head: 'extraUpkeepSteps',
  id: 'lower.extra-upkeep-steps',
  needs: ['effect:extraBeginningPhase'],
  lower: (clause, ctx) => {
    const count = arg(clause, 'count');
    if (count === undefined) {
      return {
        ok: true,
        value: [{ kind: 'extraBeginningPhase', upkeepOnly: true }],
        rule: clause.rule,
      };
    }
    if (!isIrAmount(count)) return failure(clause);
    const amount = lowerAmount(count, ctx, clause.rule);
    if (!amount.ok) return amount;
    return {
      ok: true,
      value: [{ kind: 'extraBeginningPhase', upkeepOnly: true, count: amount.value }],
      rule: clause.rule,
    };
  },
};

export const HASHATON_G7_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXTRA_BEGINNING_PHASE,
  EXTRA_UPKEEP_STEPS,
];
