/**
 * Lowering of the Klingon Fury deck, Merciful Mandate: "end the combat phase" (CR 724.2): the engine's `endCombatPhase`.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

/** "End the turn" (CR 724.1, Time Stop): the engine's `endTheTurn`. */
export const END_THE_TURN: Lowering<IrClause, Effects> = {
  head: 'endTheTurn',
  id: 'lower.end-the-turn',
  needs: ['effect:endTheTurn'],
  lower(clause) {
    const effect: Effect = { kind: 'endTheTurn' };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const END_COMBAT_PHASE: Lowering<IrClause, Effects> = {
  head: 'endCombatPhase',
  id: 'lower.end-combat-phase',
  needs: ['effect:endCombatPhase'],
  lower(clause) {
    const effect: Effect = { kind: 'endCombatPhase' };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};
