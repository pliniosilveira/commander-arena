/**
 * Lowering of "Choose target spell or ability that targets only a single permanent or player. Copy that spell or ability for each other permanent or player the spell or ability could
 * target. Each copy targets a different one of those permanents and players." (Radiant Performer; CR 707.10, 707.10e, 115.3, 115.9c): the engine's `copySpell` of the target with
 * `forEachOtherTarget`: nobody chooses, each copy has one permanent or player, other than the one the spell or ability targets, that is a legal target for it.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const COPY_FOR_EACH_OTHER_TARGET: Lowering<IrClause, Effects> = {
  head: 'copyForEachOtherTarget',
  id: 'lower.copy-for-each-other-target',
  needs: [
    'effect:copySpell',
    'selector:target',
    'selector:copyForEachOtherTarget',
    'selector:targetsOnlyPermanentOrPlayer',
  ],
  lower(clause, ctx) {
    const noun = arg(clause, 'spell');
    if (noun?.kind !== 'noun' || noun.det !== 'target') return failure(clause);
    const ref = objectRefOf(noun, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'copySpell', spell: ref.value, newTargets: 'no', forEachOtherTarget: true }],
      rule: clause.rule,
    };
  },
};

export const COPY_EACH_OTHER_TARGET_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  COPY_FOR_EACH_OTHER_TARGET,
];
