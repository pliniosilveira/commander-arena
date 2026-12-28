/** Lowering of "return that many creature cards from your graveyard to the battlefield" after a sacrifice. Same contract as effects.ts. */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const RETURN_THAT_MANY_SACRIFICED: Lowering<IrClause, Effects> = {
  head: 'returnThatManySacrificed',
  id: 'lower.return-that-many-sacrificed',
  needs: ['effect:moveToZone', 'selector:choose', 'amount:thisWay'],
  lower(clause, ctx) {
    if (ctx.lastEffectKind !== 'sacrifice') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'graveyard', controller: 'you', types: ['creature'], card: true },
            count: { kind: 'thisWay', what: 'sacrificed' },
          },
          to: 'battlefield',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const RETURN_THAT_MANY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  RETURN_THAT_MANY_SACRIFICED,
];
