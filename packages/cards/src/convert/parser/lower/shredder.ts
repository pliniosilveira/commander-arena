/**
 * Lowering of "for each other opponent, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary" (Shredder, Shadow Master; CR 508.4, 506.3, 707.2,
 * 707.9b, 205.4a): the engine's `createCopies` of the attacking creature itself for each opponent other than the player it attacks. Read only in a trigger about this creature attacking
 * (`ctx.selfAttackTrigger`), the one place where "that player" and the defending player are known.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const SELF_COPIES_ATTACKING_OTHERS: Lowering<IrClause, Effects> = {
  head: 'createSelfCopiesAttackingOthers',
  id: 'lower.create-self-copies-attacking-others',
  needs: ['effect:createCopies', 'selector:this', 'trigger:attacksAt'],
  lower(clause, ctx) {
    if (!ctx.selfAttackTrigger || clause.args.removeLegendary?.kind !== 'flag') {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'createCopies',
          objects: { kind: 'this' },
          tapped: true,
          removeSupertypes: ['legendary'],
          attackingOtherOpponents: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const SHREDDER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SELF_COPIES_ATTACKING_OTHERS,
];
