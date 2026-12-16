/**
 * Lowering of the sorceries of the Upgrades Unleashed Neon Dynasty Commander deck, Collision of Realms: "Each player shuffles all creatures they own into their library. Each player who
 * shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the
 * rest on the bottom of their library in a random order." (CR 701.24, 701.20a, 110.2a, 401.4, 401.5, 101.4): the engine's `shuffleOwnedRevealUntil` of every player.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const EACH_PLAYER_SHUFFLES_OWNED_REVEALS_UNTIL: Lowering<IrClause, Effects> = {
  head: 'eachPlayerShufflesOwnedRevealsUntil',
  id: 'lower.each-player-shuffles-owned-reveals-until',
  needs: ['effect:shuffleOwnedRevealUntil', 'selector:eachPlayer', 'selector:nontoken'],
  lower(clause) {
    const owned = arg(clause, 'owned');
    const shuffled = arg(clause, 'shuffled');
    const found = arg(clause, 'found');
    if (owned?.kind !== 'noun' || shuffled?.kind !== 'noun' || found?.kind !== 'noun') {
      return failure(clause);
    }
    const what = lowerFilter(owned);
    if (!what.ok) return what;
    const ifShuffled = lowerFilter(shuffled);
    if (!ifShuffled.ok) return ifShuffled;
    const reveal = lowerFilter(found);
    if (!reveal.ok) return reveal;
    return {
      ok: true,
      value: [
        {
          kind: 'shuffleOwnedRevealUntil',
          players: { kind: 'eachPlayer' },
          what: what.value,
          ifShuffled: ifShuffled.value,
          reveal: reveal.value,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const UPGRADES_SORCERIES_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EACH_PLAYER_SHUFFLES_OWNED_REVEALS_UNTIL,
];
