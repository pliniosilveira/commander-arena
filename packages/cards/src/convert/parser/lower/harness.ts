/**
 * Lowering of "Harness ~" (CR 701.64a): the engine's `harness` on the permanent the ability belongs to.
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const HARNESS: Lowering<IrClause, Effects> = {
  head: 'harness',
  id: 'lower.harness',
  needs: ['effect:harness'],
  lower: (clause) => ({ ok: true, value: [{ kind: 'harness' }], rule: clause.rule }),
};

export const HARNESS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [HARNESS];
