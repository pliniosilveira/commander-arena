/** Lowering of "that permanent loses all abilities" after an ability was countered (Tishana's Tidebinder). Same contract as effects.ts. */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const COUNTERED_SOURCE_LOSES_ABILITIES: Lowering<IrClause, Effects> = {
  head: 'counteredSourceLosesAbilities',
  id: 'lower.countered-source-loses-abilities',
  needs: [
    'effect:conditional',
    'condition:objectMatches',
    'effect:loseAllAbilities',
    'selector:moved',
  ],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'counter') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'conditional',
          condition: {
            kind: 'objectMatches',
            of: { kind: 'moved' },
            filter: {
              anyOf: [
                { types: ['artifact'] },
                { types: ['creature'] },
                { types: ['planeswalker'] },
              ],
            },
          },
          // CR 611.2b: the duration is over before it begins when the permanent with the ability left (nothing is lost then).
          effect: {
            kind: 'loseAllAbilities',
            objects: { kind: 'moved' },
            duration: 'forAsLongAsThisRemains',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const COUNTERED_SOURCE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  COUNTERED_SOURCE_LOSES_ABILITIES,
];
