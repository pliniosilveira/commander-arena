/**
 * Lowering of "Look at the top six cards of your library. Put up to two land cards from among them onto the battlefield tapped and the rest on the bottom of your library in a
 * random order. If you put fewer than two lands onto the battlefield this way, proliferate a number of times equal to the difference." (Expand the Sphere; CR 701.20, 401.2,
 * 110.2a, 701.34a, 608.2c): the engine's `lookAtTop` taking up to that many land cards onto the battlefield tapped, then `proliferate` as many times as the cards that moved fall
 * short of the number (`subtract` of the number and `movedCount`, never below 0).
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const LOOK_PUT_LANDS_PROLIFERATE: Lowering<IrClause, Effects> = {
  head: 'lookPutLandsProliferate',
  id: 'lower.look-put-lands-proliferate',
  needs: ['effect:lookAtTop', 'effect:proliferate'],
  lower: (clause) => {
    const count = arg(clause, 'count');
    const most = arg(clause, 'most');
    if (count?.kind !== 'number' || most?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: { types: ['land'] }, max: most.value, to: 'battlefield', tapped: true },
          rest: 'bottomRandom',
        },
        {
          kind: 'proliferate',
          times: {
            kind: 'subtract',
            of: [most.value, { kind: 'movedCount' }],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const EXPAND_SPHERE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  LOOK_PUT_LANDS_PROLIFERATE,
];
