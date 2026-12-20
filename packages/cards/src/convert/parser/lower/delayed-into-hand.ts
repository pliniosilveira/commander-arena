/**
 * Lowering of Necropotence's "Put that card into your hand at the beginning of your next end step." (CR 603.7, 603.7c, 400.7j): the engine's `delayedTrigger` at the end step (of the
 * controller's turn with "your", of any turn otherwise) whose effect puts the cards the instruction before it exiled (`moved`) into their owner's hand. The engine binds the cards as they are
 * in exile when the ability is created, so a card that left exile since is a new object and stays where it is. Read only right after an `exileTop`; after anything else it is not lowered.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

export const PUT_EXILED_INTO_HAND_AT_END_STEP: Lowering<IrClause, Effects> = {
  head: 'putExiledIntoHandAtEndStep',
  id: 'lower.put-exiled-into-hand-at-end-step',
  needs: ['effect:delayedTrigger', 'effect:moveToZone', 'selector:moved'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'exileTop') return failure(clause);
    const yours = arg(clause, 'yours');
    return {
      ok: true,
      value: [
        {
          kind: 'delayedTrigger',
          at: {
            step: 'endStep',
            whose: yours?.kind === 'flag' && yours.value ? 'you' : 'each',
          },
          effect: { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const DELAYED_INTO_HAND_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_EXILED_INTO_HAND_AT_END_STEP,
];
