/**
 * Lowering of Grime Gorger's "Exile up to one card of each card type from defending player's graveyard." (CR 205.2a, 608.2d, 508.5): the engine's `moveToZone` into exile of a `choose`
 * of cards of the defending player's graveyard, none or any number of them, no two sharing a card type (`onePerCardType`). Only where the source is the attacker
 * (`ctx.selfAttackTrigger`), as for the hand of the defending player; after anything else it is not lowered (never guessed).
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const EXILE_ONE_PER_CARD_TYPE: Lowering<IrClause, Effects> = {
  head: 'exileOnePerCardType',
  id: 'lower.exile-one-per-card-type',
  needs: [
    'effect:moveToZone',
    'selector:choose',
    'selector:defendingPlayer',
    'ability:chooseFromGraveyardOf',
    'ability:chooseOnePerCardType',
  ],
  lower(clause, ctx) {
    // CR 508.5: the defending player is the player the attacking creature attacks; only where the source is the attacker.
    if (!ctx.selfAttackTrigger) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'graveyard', controller: 'you' },
            anyNumber: true,
            optional: true,
            onePerCardType: true,
            fromGraveyardOf: { kind: 'defendingPlayer' },
          },
          to: 'exile',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const EXILE_ONE_PER_CARD_TYPE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_ONE_PER_CARD_TYPE,
];
