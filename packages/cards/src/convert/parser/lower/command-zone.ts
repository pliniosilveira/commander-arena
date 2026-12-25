/** Lowering of the ability of a card that works from the command zone (issue 218, `effect.put-self-from-command-zone`). */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "Put ~ onto the battlefield from the command zone." (CR 113.6b, 400.7): the engine's `moveToZone` of `this` to the battlefield in an activated ability of the card itself,
 * which then has `functionsIn: 'command'` (`usedCommandSource`).
 */
const PUT_SELF_FROM_COMMAND_ZONE: Lowering<IrClause, Effects> = {
  head: 'putSelfFromCommandZone',
  id: 'lower.put-self-from-command-zone',
  needs: ['effect:moveToZone', 'selector:this', 'ability:functionsInCommandZone'],
  lower(clause, ctx) {
    if (!ctx.activatedBody) return failure(clause);
    ctx.usedCommandSource = true;
    return {
      ok: true,
      value: [
        { kind: 'moveToZone', objects: { kind: 'this' }, to: 'battlefield', controller: 'you' },
      ],
      rule: clause.rule,
    };
  },
};

export const COMMAND_ZONE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_SELF_FROM_COMMAND_ZONE,
];
