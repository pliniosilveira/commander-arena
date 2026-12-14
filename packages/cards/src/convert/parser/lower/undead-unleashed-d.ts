/**
 * Lowering of groups 7 and 8 of the Undead Unleashed deck: "Each player mills three cards. Exile up to two creature cards put into graveyards this way." (Stitcher Geralf) and "Each player
 * mills three cards. You may exile a creature card from among the cards milled this way." (Shadow Kin): the engine's `moveToZone` into exile of a `choose` among the cards the mill before
 * it put into graveyards (`fromMoved`), in every player's graveyard (`fromAnyGraveyard`), none up to the number with "up to" or "you may" (`optional`), exactly the number without.
 * What the exile moved is what `moved` names afterwards, so "the total power of the cards exiled this way" and "that card" read it.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const EXILE_FROM_AMONG_MILLED: Lowering<IrClause, Effects> = {
  head: 'exileFromAmongMilled',
  id: 'lower.exile-from-among-milled',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseAmongMovedExile'],
  // The sentence's "you may" and the rule's own are the same offer: the engine asks once, a choice of none or one card (CR 608.2d).
  acceptsOptional: true,
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    // "Them" and "put into graveyards this way" are the cards of the mill right before: after any other instruction they name something this lowering does not know (CR 608.2c).
    // A mill by the controller puts its cards into the controller's graveyard only, a mill by each player into every graveyard: the choice reads every graveyard either way.
    if (objects?.kind !== 'noun' || (!ctx.milled && !ctx.milledEach)) return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    const may = arg(clause, 'may');
    const optional = clause.optional || objects.upTo || (may?.kind === 'flag' && may.value);
    const count = objects.count;
    if (count !== undefined && count.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            // `controller` is what the validator asks of a choice; the engine reads the cards of every graveyard (`fromAnyGraveyard`).
            filter: { ...filter.value, zone: 'graveyard', controller: 'you' },
            ...(count === undefined ? {} : { count: count.value }),
            ...(optional ? { optional: true as const } : {}),
            fromMoved: true,
            fromAnyGraveyard: true,
          },
          to: 'exile',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const UNDEAD_UNLEASHED_D_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_FROM_AMONG_MILLED,
];
