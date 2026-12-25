/**
 * Lowerings of the Heavenly Inferno deck (issue 220, group B).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "Sacrifice ~ at the beginning of the next end step" (Dragon Whelp; CR 603.7, 603.7c, 701.21a): a delayed ability about the permanent with the ability, the engine's
 * `delayedTrigger` of a `sacrifice` of `this`. Only a permanent's own ability has one.
 */
const SACRIFICE_SELF_AT_END_STEP: Lowering<IrClause, Effects> = {
  head: 'sacrificeSelfAtEndStep',
  id: 'lower.sacrifice-self-at-end-step',
  needs: ['effect:delayedTrigger', 'effect:sacrifice'],
  lower(clause, ctx) {
    if (ctx.owner === 'spell') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: { kind: 'sacrifice', objects: { kind: 'this' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const HEAVENLY_B_LOWERINGS = [SACRIFICE_SELF_AT_END_STEP];
