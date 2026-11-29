/**
 * "You may choose new targets for any number of other spells and/or abilities." (CR 115.7d, Boltbender): the engine's `chooseNewTargets`. The offer is the question itself (the player may
 * answer with the targets the spell or ability has), so the clause's own "you may" needs no `may` around the effect.
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const CHOOSE_NEW_TARGETS: Lowering<IrClause, Effects> = {
  head: 'chooseNewTargets',
  id: 'lower.choose-new-targets',
  needs: ['effect:chooseNewTargets'],
  acceptsOptional: true,
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'chooseNewTargets' }],
    rule: clause.rule,
  }),
};

export const CHOOSE_NEW_TARGETS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_NEW_TARGETS,
];
