/**
 * Lowering of "Its controller sacrifices it at the beginning of the next end step." (CR 603.7c, 701.21a, 400.7): "it" is the permanent the instruction before put onto the
 * battlefield (the engine's `moved`); after anything else the sentence is not lowered.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

export const PUT_END_STEP_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  {
    head: 'controllerSacrificesPutAtEndStep',
    id: 'lower.controller-sacrifices-put-at-end-step',
    needs: ['effect:delayedTrigger', 'effect:sacrifice', 'selector:moved'],
    lower(clause, ctx) {
      if (ctx.movedOnto === null || ctx.tokensMade) return failure(clause);
      return {
        ok: true,
        value: [
          {
            kind: 'delayedTrigger',
            at: { step: 'endStep', whose: 'each' },
            effect: { kind: 'sacrifice', objects: { kind: 'moved' }, byController: true },
          },
        ],
        rule: clause.rule,
      };
    },
  },
];
