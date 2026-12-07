/**
 * Lowering of "You may choose new targets for target instant or sorcery spell. Then copy that spell. You may choose new targets for the copy." (Wild Ricochet; CR 115.7d, 707.10,
 * 707.10c): the engine's `chooseNewTargets` of the target spell, then `copySpell` of it with new targets the controller may choose.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const RETARGET_THEN_COPY_SPELL: Lowering<IrClause, Effects> = {
  head: 'retargetThenCopySpell',
  id: 'lower.retarget-then-copy-spell',
  needs: ['effect:chooseNewTargets', 'effect:copySpell', 'effect:moveToZone'],
  lower(clause, ctx) {
    const noun = arg(clause, 'spell');
    if (noun?.kind !== 'noun') return failure(clause);
    const ref = objectRefOf(noun, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'chooseNewTargets', spell: ref.value },
        { kind: 'copySpell', spell: ref.value, newTargets: 'may' },
      ],
      rule: clause.rule,
    };
  },
};

export const WILD_RICOCHET_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  RETARGET_THEN_COPY_SPELL,
];
