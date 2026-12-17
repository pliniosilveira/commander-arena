/**
 * "Each land you control of that type becomes a copy of target creature you control until end of turn and gains haste until end of turn" (March from Velis Vel; CR 707.2, 613.2a, 611.2c):
 * the engine's `becomeCopy` of the group, of the target of the ability, until end of turn. The keywords are lowered by the plain `grantKeyword` clauses the rule makes before it.
 */
import type { IrClause } from '../ir/types';
import { type Effects, eachObject, failure, operand } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const BECOME_COPY_GROUP: Lowering<IrClause, Effects> = {
  head: 'becomeCopyGroup',
  id: 'lower.become-copy-group',
  needs: ['effect:becomeCopy', 'selector:each', 'selector:target', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const of = operand(clause, 'of');
    if (of?.kind !== 'noun' || clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    if (source.value.kind !== 'target') return failure(clause);
    const ref = source.value;
    const lowered = eachObject(
      clause,
      ctx,
      (objects) => ({ kind: 'becomeCopy', objects, of: ref, duration: 'untilEndOfTurn' }),
      'objects',
    );
    if (!lowered.ok) return lowered;
    const [only, ...more] = lowered.value;
    if (only === undefined || more.length > 0) return failure(clause);
    if (only.kind !== 'becomeCopy' || only.objects.kind !== 'each') return failure(clause);
    // "Each other creature becomes a copy of target ..." (Mirrorweave): "other" is other than the target the effect names (CR 608.2c), not the source of the spell.
    const subject = operand(clause, 'objects');
    if (subject?.kind === 'noun' && subject.other === true) {
      const { other: _source, ...filter } = only.objects.filter;
      return {
        ok: true,
        value: [{ ...only, objects: { kind: 'each', filter, except: ref } }],
        rule: clause.rule,
      };
    }
    return lowered;
  },
};

export const GROUP_BECOMES_COPY_LOWERINGS = [BECOME_COPY_GROUP];
