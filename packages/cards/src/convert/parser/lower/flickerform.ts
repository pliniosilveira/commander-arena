/** Lowering of Flickerform (issue 218): the engine's `flickerWithAuras` of the permanent the Aura enchants (CR 603.7c, 303.4f). */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const FLICKER_WITH_AURAS: Lowering<IrClause, Effects> = {
  head: 'flickerWithAuras',
  id: 'lower.flicker-with-auras',
  needs: ['effect:flickerWithAuras'],
  lower(clause) {
    return {
      ok: true,
      value: [{ kind: 'flickerWithAuras', object: { kind: 'attached' } }],
      rule: clause.rule,
    };
  },
};

export const FLICKERFORM_LOWERINGS = [FLICKER_WITH_AURAS];
