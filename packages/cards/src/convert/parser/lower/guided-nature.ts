/**
 * Lowerings of the Guided by Nature deck (issue 219).
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { FeatureRef } from './features';
import type { Lowering } from './types';

/**
 * "Each player chooses a creature type and returns any number of cards of that type from their graveyard to their hand." (Grave Sifter; CR 101.4, 205.3m, 608.2d): the choice of every
 * player, then each returns cards of their own type.
 */
const EACH_PLAYER_CHOOSES_TYPE_RETURNS_CARDS: Lowering<IrClause, Effects> = {
  head: 'eachPlayerChoosesTypeReturnsCards',
  id: 'lower.each-player-chooses-type-returns-cards',
  needs: [
    'effect:chooseCreatureType',
    'selector:chooseCreatureTypePlayers',
    'effect:eachPlayerReturnsFromGraveyard',
  ],
  lower(clause) {
    return {
      ok: true,
      value: [
        { kind: 'chooseCreatureType', players: { kind: 'eachPlayer' } },
        {
          kind: 'eachPlayerReturnsFromGraveyard',
          players: { kind: 'eachPlayer' },
          filter: { zone: 'graveyard', chosenType: true },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** Features the lowerings of this file can name, for the dimension test. */
export const GUIDED_NATURE_NEEDS: readonly FeatureRef[] = [
  'effect:chooseCreatureType',
  'selector:chooseCreatureTypePlayers',
  'effect:eachPlayerReturnsFromGraveyard',
];

export const GUIDED_NATURE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EACH_PLAYER_CHOOSES_TYPE_RETURNS_CARDS,
];
