/**
 * Lowerings of group D of the Landing Party deck (U.S.S. Farragut, Bold Explorer; The Guardian of Forever; T'Pring, Never Parted; S.S. Botany Bay).
 */
import { arg, type Effects, eachObject, failure, operand } from './clauses';
import type { Lowering } from './types';
import type { IrClause } from '../ir/types';

/**
 * "Put it on the bottom of your library." (U.S.S. Farragut, CR 401.3, 400.3): the engine's `moveToZone` of the card the instruction before it put onto the battlefield from the
 * controller's own hand (`moved`), to the top or the bottom of its owner's library, which is the controller's. Refused after any other instruction.
 */
const PUT_IT_YOUR_LIBRARY: Lowering<IrClause, Effects> = {
  head: 'putItYourLibrary',
  id: 'lower.put-it-your-library',
  needs: ['effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    const to = arg(clause, 'to');
    if (to?.kind !== 'zoneSpec' || to.zone !== 'library' || to.position === undefined) {
      return failure(clause);
    }
    const position = to.position;
    if (ctx.putFromHandRef === null || ctx.putFromHandRef !== ctx.searched) return failure(clause);
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'moveToZone', objects, to: 'library', position }),
      'objects',
      { moved: true },
    );
    if (!lowered.ok) return lowered;
    return lowered.value.every((e) => e.kind === 'moveToZone' && e.objects.kind === 'moved')
      ? lowered
      : failure(clause);
  },
};

/**
 * "Return that card to the battlefield under its owner's control at the beginning of the next end step." (The Guardian of Forever, CR 400.7j, 603.7c, 110.2a): the engine's `delayedTrigger`
 * at the end step of each turn whose effect moves the card the cost of the ability sacrificed (`sacrificedCostCard`) to the battlefield under its owner's control. Only "that card" bound
 * by the binding pass to the permanent a cost sacrificed (`det` `sacrificed`), in an activated ability; refused anywhere else.
 */
const RETURN_THAT_CARD_AT_END_STEP: Lowering<IrClause, Effects> = {
  head: 'returnThatCardAtEndStep',
  id: 'lower.return-that-card-at-end-step',
  needs: ['effect:delayedTrigger', 'effect:moveToZone', 'selector:sacrificedCostCard'],
  lower(clause, ctx) {
    const noun = operand(clause, 'objects');
    if (noun?.kind !== 'noun' || noun.det !== 'sacrificed' || ctx.sacrificedRef !== null) {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'sacrificedCostCard' },
            to: 'battlefield',
            controller: 'owner',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const LANDING_PARTY_D_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_IT_YOUR_LIBRARY,
  RETURN_THAT_CARD_AT_END_STEP,
];
