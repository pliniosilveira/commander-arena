/**
 * Lowerings of the Blame Game deck (Murders at Karlov Manor): suspect (CR 701.60) and the draw of a trigger about the combat damage opponents' creatures dealt (CR 603.2c). Same
 * contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import { type Effects, eachObject, failure } from './clauses';
import type { Lowering } from './types';

/** "Suspect target creature", "suspect it" (CR 701.60a): the engine's `suspect` on what the operand names. */
const SUSPECT: Lowering<IrClause, Effects> = {
  head: 'suspect',
  id: 'lower.suspect',
  needs: ['effect:suspect'],
  lower: (clause, ctx) =>
    eachObject(clause, ctx, (objects) => ({ kind: 'suspect', objects }), 'objects', {
      moved: true,
      token: true,
    }),
};

/**
 * "You and the controller of those creatures each draw a card." (CR 603.2c, 121.1): the engine's `draw` of one card by you and the controller of each creature that dealt the combat damage
 * of the trigger. Refused in any other ability: "those creatures" means the creatures of the group a combat damage batch trigger names.
 */
const DRAW_YOU_AND_SOURCE_CONTROLLERS: Lowering<IrClause, Effects> = {
  head: 'drawYouAndSourceControllers',
  id: 'lower.draw-you-and-source-controllers',
  needs: ['effect:draw', 'selector:triggerSourceControllers'],
  lower(clause, ctx) {
    if (!ctx.damageBatchTrigger || !ctx.opponentsCreaturesBatchTrigger) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'draw',
          player: { kind: 'all', of: [{ kind: 'you' }, { kind: 'triggerSourceControllers' }] },
          count: 1,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const SUSPECT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SUSPECT,
  DRAW_YOU_AND_SOURCE_CONTROLLERS,
];
