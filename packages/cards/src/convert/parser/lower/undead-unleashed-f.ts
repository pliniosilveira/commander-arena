/**
 * Lowering of group 10 of the Undead Unleashed deck: "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control."
 * (Ghouls' Night Out): the engine's `moveToZone` onto the battlefield of a `choose` with `eachGraveyard`, one card required from each graveyard, all entering together under the
 * controller's control (CR 608.2d, 404.1, 110.2a, 603.6a). What the cards moved are is what `moved` names afterwards.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const RETURN_ONE_FROM_EACH_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'returnOneFromEachGraveyard',
  id: 'lower.return-one-from-each-graveyard',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseEachGraveyardBattlefield'],
  lower(clause) {
    const objects = arg(clause, 'objects');
    if (objects?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            // `controller` is what the validator asks of a choice; the engine reads the cards of each graveyard in turn (`eachGraveyard`).
            filter: { ...filter.value, zone: 'graveyard', controller: 'you' },
            eachGraveyard: true,
          },
          to: 'battlefield',
          controller: 'you',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const UNDEAD_UNLEASHED_F_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  RETURN_ONE_FROM_EACH_GRAVEYARD,
];
