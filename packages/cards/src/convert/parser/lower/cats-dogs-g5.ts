/**
 * Lowering of group 5 of the Raining Cats and Dogs deck (issue 147), Warp World: "Each player shuffles all permanents they own into their library, then reveals that many cards from the
 * top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards
 * revealed this way that weren't put onto the battlefield on the bottom of their library." (CR 701.24, 701.20a, 110.2a, 401.4): the engine's `shuffleOwnedRevealPut` of every player, a stage for
 * each list of card types.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const SHUFFLE_OWNED_REVEAL_PUT: Lowering<IrClause, Effects> = {
  head: 'shuffleOwnedRevealPut',
  id: 'lower.shuffle-owned-reveal-put',
  needs: ['effect:shuffleOwnedRevealPut', 'selector:eachPlayer'],
  lower(clause) {
    const first = arg(clause, 'first');
    const second = arg(clause, 'second');
    if (first?.kind !== 'noun' || second?.kind !== 'noun') return failure(clause);
    const one = lowerFilter(first);
    if (!one.ok) return one;
    const two = lowerFilter(second);
    if (!two.ok) return two;
    return {
      ok: true,
      value: [
        {
          kind: 'shuffleOwnedRevealPut',
          players: { kind: 'eachPlayer' },
          stages: [one.value, two.value],
        },
      ],
      rule: clause.rule,
    };
  },
};

export const CATS_DOGS_G5_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  SHUFFLE_OWNED_REVEAL_PUT,
];
