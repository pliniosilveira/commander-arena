/**
 * "You may choose new targets for target spell or ability." (Deflecting Swat; CR 115.7d): the engine's `chooseNewTargets` of the target spell or ability on the stack. The offer is the question
 * itself (the player may answer with the targets it has), so the clause's own "you may" needs no `may` around the effect.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const CHOOSE_NEW_TARGETS_OF_TARGET: Lowering<IrClause, Effects> = {
  head: 'chooseNewTargetsOfTarget',
  id: 'lower.choose-new-targets-of-target',
  needs: ['effect:chooseNewTargets'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const noun = arg(clause, 'spell');
    if (noun?.kind !== 'noun') return failure(clause);
    const ref = objectRefOf(noun, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'chooseNewTargets', spell: ref.value }],
      rule: clause.rule,
    };
  },
};

export const CHOOSE_NEW_TARGETS_OF_TARGET_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_NEW_TARGETS_OF_TARGET,
];
