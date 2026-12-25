/**
 * Clause lowering of "Return all creatures blocking or blocked by target creature to their owner's hand" (CR 509.1g, 509.1h): the target is a creature slot and the objects are its
 * combat partners (`ObjectRef` `combatPartners`), returned together.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

export const RETURN_COMBAT_PARTNERS: Lowering<IrClause, Effects> = {
  head: 'returnCombatPartners',
  id: 'lower.return-combat-partners',
  needs: ['effect:moveToZone'],
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    if (subject?.kind !== 'noun' || !subject.filter.types?.includes('creature')) {
      return failure(clause);
    }
    const target = objectSelectorOf(subject, ctx);
    if (!target.ok) return target;
    if (target.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'combatPartners', of: target.value },
          to: 'hand',
        },
      ],
      rule: clause.rule,
    };
  },
};
