/**
 * Lowering of the Legends' Legacy deck, group G2 (Dihada, Binder of Wills): reveal the top cards, put any number of the legendary ones into the hand and the rest into the graveyard.
 * Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "Reveal the top four cards of your library. Put any number of legendary cards from among them into your hand and the rest into your graveyard." (Dihada, CR 701.20a, 608.2d,
 * 608.2c): the engine's `lookAtTop` of a reveal (`revealAll`) whose take is any number (`take.any`) of the cards of the kind into the hand, the rest into the graveyard. The cards put
 * into the graveyard are what `moved` names (`movedIsRest`), for the "for each card put into your graveyard this way" of the next sentence.
 */
const REVEAL_PUT_ANY_HAND_REST_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'revealPutAnyHandRestGraveyard',
  id: 'lower.reveal-put-any-hand-rest-graveyard',
  needs: ['effect:lookAtTop', 'ability:lookTakeAny', 'ability:lookTakeRestMoved'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: { filter: filter.value, max: 1, to: 'hand', any: true },
          rest: 'graveyard',
          movedIsRest: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal the top six cards of your library. Put up to three enchantment cards from among them into your hand and the rest of the revealed cards into your graveyard." (Kruphix's Insight,
 * CR 701.20a, 608.2d): the engine's `lookAtTop` of a reveal (`revealAll`) whose take is at most that many cards of the kind (`take.max`, "you may": none is allowed) into the hand, the rest
 * into the graveyard.
 */
const REVEAL_PUT_UP_TO_HAND_REST_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'revealPutUpToHandRestGraveyard',
  id: 'lower.reveal-put-up-to-hand-rest-graveyard',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    const taken = arg(clause, 'taken');
    if (card?.kind !== 'noun' || taken?.kind !== 'number') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: { filter: filter.value, max: taken.value, to: 'hand' },
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const LEGENDS_LEGACY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_PUT_ANY_HAND_REST_GRAVEYARD,
  REVEAL_PUT_UP_TO_HAND_REST_GRAVEYARD,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const LEGENDS_LEGACY_NEEDS: readonly FeatureRef[] = [
  'effect:lookAtTop',
  'ability:lookTakeAny',
  'ability:lookTakeRestMoved',
];
