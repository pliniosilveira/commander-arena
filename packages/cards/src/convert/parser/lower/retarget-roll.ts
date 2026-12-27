/**
 * The lowerings of rules/effect/retarget-roll.ts (Wyll's Reversal): a target that is a spell or ability with one or more targets, and the instructions on "that spell or ability".
 */
import type { Effect, TargetSpec } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { LowerContext, Lowering } from './types';

/** The target the first sentence declared, if it did. */
function chosenStack(ctx: LowerContext): TargetSpec | undefined {
  return ctx.targets.find(
    (t) => t.what.kind === 'object' && t.what.filter.targetCountAtLeast === 1,
  );
}

const CHOOSE: Lowering<IrClause, Effects> = {
  head: 'chooseStackWithTargets',
  id: 'lower.choose-stack-with-targets',
  needs: [],
  lower(clause, ctx) {
    if (ctx.targets.length > 0) return failure(clause);
    ctx.targets.push({
      id: 't1',
      what: { kind: 'object', filter: { zone: 'stack', targetCountAtLeast: 1 } },
    });
    return { ok: true, value: [], rule: clause.rule };
  },
};

const RETARGET: Lowering<IrClause, Effects> = {
  head: 'retargetThatStack',
  id: 'lower.retarget-that-stack',
  needs: ['effect:chooseNewTargets'],
  lower(clause, ctx) {
    const target = chosenStack(ctx);
    if (target === undefined) return failure(clause);
    const effect: Effect = { kind: 'chooseNewTargets', spell: { kind: 'target', id: target.id } };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

const COPY: Lowering<IrClause, Effects> = {
  head: 'copyThatStack',
  id: 'lower.copy-that-stack',
  needs: ['effect:copySpell'],
  lower(clause, ctx) {
    const target = chosenStack(ctx);
    if (target === undefined) return failure(clause);
    const effect: Effect = {
      kind: 'copySpell',
      spell: { kind: 'target', id: target.id },
      newTargets: 'may',
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const RETARGET_ROLL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE,
  RETARGET,
  COPY,
];
