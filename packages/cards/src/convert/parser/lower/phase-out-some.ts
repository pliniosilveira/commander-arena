/**
 * Lowering of "You may have any number of them phase out" (Change of Plans; CR 702.26a, 608.2d): the controller chooses none, some or all of the objects the target slot of the earlier
 * instruction named that are still on the battlefield, and they phase out. The engine's `chooseObjects` with `fromTarget`, then `phaseOut` of the choice.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import type { Lowering } from './types';

const CHOSEN = 'phaseOutSome';

const PHASE_OUT_ANY_NUMBER_OF_THEM: Lowering<IrClause, Effects> = {
  head: 'phaseOutAnyNumberOfThem',
  id: 'lower.phase-out-any-number-of-them',
  needs: ['effect:chooseObjects', 'selector:chooseObjectsFromTarget', 'effect:phaseOut'],
  lower(clause, ctx) {
    // "Them" is the objects of the last object slot of this spell or ability, which must name several (a count of X, "up to", "any number").
    const slot = [...ctx.targets].reverse().find((t) => t.what.kind === 'object');
    if (slot === undefined) return failure(clause);
    const several = slot.countX === true || (slot.max ?? 1) > 1;
    if (!several) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id: CHOSEN,
          filter: { controller: 'you' },
          count: 1,
          anyNumber: true,
          fromTarget: slot.id,
        },
        { kind: 'phaseOut', objects: { kind: 'chosen', id: CHOSEN } },
      ],
      rule: clause.rule,
    };
  },
};

export const PHASE_OUT_SOME_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PHASE_OUT_ANY_NUMBER_OF_THEM,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const PHASE_OUT_SOME_NEEDS: readonly FeatureRef[] = [
  'effect:chooseObjects',
  'selector:chooseObjectsFromTarget',
  'effect:phaseOut',
];
