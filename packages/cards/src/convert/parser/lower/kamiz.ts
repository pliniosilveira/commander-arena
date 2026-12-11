/**
 * Lowering of "Choose another attacking creature with lesser power." (Kamiz, Obscura Oculus; CR 608.2d, 208.1): the engine's `chooseObjects` of the attackers whose power is under the power
 * of the creature the ability targets, read after the instructions before it. "That creature" of the next sentence is the creature chosen (`ctx.chosenObjectRefs`).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const CHOOSE_LESSER_POWER: Lowering<IrClause, Effects> = {
  head: 'chooseLesserPower',
  id: 'lower.choose-lesser-power',
  needs: ['effect:chooseObjects', 'selector:powerLessThan', 'selector:target'],
  lower: (clause, ctx) => {
    const noun = operand(clause, 'objects');
    if (noun?.kind !== 'noun' || noun.det !== 'a' || noun.ref === undefined) return failure(clause);
    // The creature to be under is the one target of the ability ("target attacking creature ... lesser power"); with no or several targets the words name nothing.
    const [only, ...more] = ctx.targets;
    if (only === undefined || more.length > 0 || only.what.kind !== 'object') {
      return failure(clause);
    }
    const blocked = missingFeatures(['effect:chooseObjects', 'selector:powerLessThan']);
    if (blocked.length > 0) return failure(clause, blocked);
    const filter = lowerFilter(noun);
    if (!filter.ok) return filter;
    // "Another" is the creature the power is compared with, which is never under its own power: no `other` of the source (Kamiz itself may be chosen).
    const { other: _other, ...attackers } = filter.value;
    void _other;
    ctx.chosenObjectRefs.add(noun.ref);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseObjects',
          id: noun.ref,
          filter: { ...attackers, powerLessThan: { kind: 'target', id: only.id } },
          count: 1,
          exactly: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const KAMIZ_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [CHOOSE_LESSER_POWER];
