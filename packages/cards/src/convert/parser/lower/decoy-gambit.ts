/**
 * Lowering of the Arcane Maelstrom deck (Decoy Gambit): "For each opponent, choose up to one target creature that player controls, then return that creature to its owner's hand unless
 * its controller has you draw a card."
 */
import type { IrClause } from '../ir/types';
import { type Effects, eachObject, failure } from './clauses';
import type { Lowering } from './types';

/** The engine's `returnUnlessDraw` of the creatures of the slot with one target for each opponent (CR 101.4, 608.2d, 400.3). */
const RETURN_UNLESS_DRAW: Lowering<IrClause, Effects> = {
  head: 'returnUnlessDraw',
  id: 'lower.return-unless-draw',
  needs: ['effect:returnUnlessDraw', 'selector:target'],
  lower(clause, ctx) {
    const lowered = eachObject(clause, ctx, (objects) => ({ kind: 'returnUnlessDraw', objects }));
    if (!lowered.ok) return lowered;
    return lowered.value.length === 1 &&
      lowered.value[0]?.kind === 'returnUnlessDraw' &&
      lowered.value[0].objects.kind === 'target'
      ? lowered
      : failure(clause);
  },
};

export const DECOY_GAMBIT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [RETURN_UNLESS_DRAW];
