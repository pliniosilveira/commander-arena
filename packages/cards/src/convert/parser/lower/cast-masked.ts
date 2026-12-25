/**
 * Lowering of Illusionary Mask's ability (`effect.cast-face-down-masked`). Same contract as effects.ts: each lowering declares the engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

/** (CR 608.2g, 708.4): the engine's `castFree` of a creature card in the hand, cast face down (`masked`). */
export const CAST_FACE_DOWN_MASKED: Lowering<IrClause, Effects> = {
  head: 'castFaceDownMasked',
  id: 'lower.cast-face-down-masked',
  needs: ['effect:castFree'],
  lower(clause) {
    return {
      ok: true,
      rule: clause.rule,
      value: [
        {
          kind: 'castFree',
          objects: {
            kind: 'choose',
            filter: { zone: 'hand', controller: 'you', types: ['creature'] },
          },
          masked: true,
        },
      ],
    };
  },
};

export const CAST_MASKED_LOWERINGS = [CAST_FACE_DOWN_MASKED];
