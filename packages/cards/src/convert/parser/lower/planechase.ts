/** Lowerings of the Planechase actions and replacements (CR 701.31a, 311.7, 901.3): understood, with nothing to do in a game with no planar deck. */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const action = (
  head: string,
  value: Extract<Effect, { kind: 'planechase' }>['action'],
): Lowering<IrClause, Effects> => ({
  head,
  id: `lower.${head}`,
  needs: ['effect:planechase'],
  lower(clause) {
    return { ok: true, value: [{ kind: 'planechase', action: value }], rule: clause.rule };
  },
});

export const PLANECHASE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  action('planeswalk', 'planeswalk'),
  action('chaosEnsues', 'chaosEnsues'),
  action('rollPlanarDie', 'rollPlanarDie'),
];
