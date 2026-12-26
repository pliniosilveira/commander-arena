/** Lowerings of the convoker and battle clauses (CR 702.51c, 310.9): see `rules/effect/convoke.ts`. */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const CONVOKERS_COUNTER: Lowering<IrClause, Effects> = {
  head: 'convokersCounter',
  id: 'lower.convokers-counter',
  needs: ['effect:addCounters', 'selector:convokers'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'addCounters', objects: { kind: 'convokers' }, counter: '+1/+1', count: 1 }],
    rule: clause.rule,
  }),
};

const EXILE_ALL_BUT_CONVOKER_TYPES: Lowering<IrClause, Effects> = {
  head: 'exileAllButConvokerTypes',
  id: 'lower.exile-all-but-convoker-types',
  needs: ['effect:exile', 'selector:noTypeSharedWithConvokers'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'exile',
        objects: {
          kind: 'each',
          filter: {
            zone: 'battlefield',
            anyOf: [
              { types: ['creature'], noTypeSharedWithConvokers: true },
              { types: ['artifact'] },
              { types: ['enchantment'] },
            ],
          },
        },
      },
    ],
    rule: clause.rule,
  }),
};

const DAMAGE_OPPONENTS_AND_BATTLES: Lowering<IrClause, Effects> = {
  head: 'damageOpponentsAndBattles',
  id: 'lower.damage-opponents-and-battles',
  needs: ['effect:dealDamage', 'selector:protectedByOpponent'],
  lower: (clause) => {
    const amount = arg(clause, 'amount');
    if (amount?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'dealDamage', amount: amount.value, to: { kind: 'eachOpponent' } },
        {
          kind: 'dealDamage',
          amount: amount.value,
          to: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['battle'], protectedByOpponent: true },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const CONVOKE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CONVOKERS_COUNTER,
  EXILE_ALL_BUT_CONVOKER_TYPES,
  DAMAGE_OPPONENTS_AND_BATTLES,
];
