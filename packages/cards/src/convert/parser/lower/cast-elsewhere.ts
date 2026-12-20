/**
 * The lowerings of `rules/effect/cast-elsewhere.ts` (the "cast" group of the Kellan, the Kid deck, issue 1148) that are instructions of their own.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "Look at that many cards from the top of your library. You may exile a nonland card from among them. Put the rest on the bottom of your library in a random order. You may cast the exiled
 * card without paying its mana cost." (The Key to the Vault, CR 401.2, 401.4, 406.3, 608.2g, 118.9): the engine's `lookAtTop` of as many cards as the damage of the combat damage event, up to
 * one nonland card exiled face up (what `moved` names afterwards), the rest on the bottom in a random order, then a `castFree` of that card as the ability resolves. Only in the effect of a
 * trigger on combat damage to a player, whose damage "that many" is.
 */
const LOOK_THAT_MANY_EXILE_NONLAND_CAST_FREE: Lowering<IrClause, Effects> = {
  head: 'lookThatManyExileNonlandCastFree',
  id: 'lower.look-that-many-exile-nonland-cast-free',
  needs: ['effect:lookAtTop', 'amount:triggerDamage', 'effect:castFree', 'selector:moved'],
  lower(clause, ctx) {
    if (!ctx.combatDamageToPlayerTrigger) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: { kind: 'triggerDamage' },
          take: { filter: { notTypes: ['land'] }, max: 1, to: 'exile' },
          rest: 'bottomRandom',
        },
        { kind: 'castFree', objects: { kind: 'moved' } },
      ],
      rule: clause.rule,
    };
  },
};

export const CAST_ELSEWHERE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  LOOK_THAT_MANY_EXILE_NONLAND_CAST_FREE,
];
