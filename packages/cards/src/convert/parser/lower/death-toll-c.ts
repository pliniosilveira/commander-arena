/**
 * Lowerings of the Death Toll deck, group C (Mulch, Wrenn and Seven, Professor Onyx, Ob Nixilis Reignited, Grist the Hunger Tide). Same contract as effects.ts: each declares the
 * engine features it needs and is checked before it runs.
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "Reveal the top four cards of your library. Put all land cards revealed this way into your hand and the rest into your graveyard." (Mulch, CR 701.20a, 608.2c): the engine's
 * `lookAtTop` of a reveal (`revealAll`) that takes every card of the kind (`take.all`) into the hand, the rest into the graveyard.
 */
const REVEAL_PUT_ALL_HAND: Lowering<IrClause, Effects> = {
  head: 'revealPutAllHand',
  id: 'lower.reveal-put-all-hand',
  needs: ['effect:lookAtTop', 'ability:lookTakeAll'],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    // Sylvan Messenger (CR 401.4): "the rest on the bottom of your library in any order": the controller chooses the order.
    const bottom = arg(clause, 'bottomAnyOrder');
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: { filter: filter.value, max: 1, to: 'hand', all: true },
          rest: bottom?.kind === 'flag' && bottom.value ? 'bottomChosen' : 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Look at the top three cards of your library. Put one of them into your hand and the rest into your graveyard." (Professor Onyx, CR 401.2, 701.20a): the engine's `lookAtTop`,
 * exactly one card of any kind into the hand without being revealed, the rest into the graveyard.
 */
const LOOK_TAKE_ONE_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'lookTakeOneGraveyard',
  id: 'lower.look-take-one-graveyard',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const taken = arg(clause, 'taken');
    if (taken?.kind !== 'number') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          take: { filter: {}, max: taken.value, min: taken.value, hidden: true },
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal the top two cards of your library. Put one of them into your hand and the other into your graveyard." (Chrome Courier, CR 701.20a, 608.2c): the engine's `lookAtTop` of a
 * reveal (both cards shown), exactly one card of any kind into the hand, the other into the graveyard.
 */
const REVEAL_TAKE_ONE_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'revealTakeOneGraveyard',
  id: 'lower.reveal-take-one-graveyard',
  needs: ['effect:lookAtTop'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'lookAtTop',
        count: 2,
        revealAll: true,
        take: { filter: {}, max: 1, min: 1 },
        rest: 'graveyard',
      },
    ],
    rule: clause.rule,
  }),
};

/**
 * "Put any number of land cards from your hand onto the battlefield tapped." (Wrenn and Seven, CR 608.2d, 110.2a): the engine's `moveToZone` of a `choose` selector of the cards of the
 * kind in the controller's hand, optional, with as many as the hand holds of that kind as the most (the amount is read as the effect runs); they enter under their control.
 */
const PUT_ANY_NUMBER_FROM_HAND: Lowering<IrClause, Effects> = {
  head: 'putAnyNumberFromHand',
  id: 'lower.put-any-number-from-hand',
  needs: ['effect:moveToZone', 'selector:choose', 'amount:countOf'],
  lower(clause) {
    const card = arg(clause, 'card');
    const tapped = arg(clause, 'tapped');
    if (card?.kind !== 'noun' || tapped?.kind !== 'flag') return failure(clause);
    const filter = lowerFilter(card);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: filter.value,
            count: { kind: 'countOf', filter: filter.value },
            optional: true,
          },
          to: 'battlefield',
          ...(tapped.value ? { tapped: true } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "You may put up to three land cards from your hand onto the battlefield tapped." (Lt. Arex, Ever-Adapting, CR 608.2d, 110.2a): the engine's `moveToZone` of an optional `choose`
 * selector of the cards of the kind in the controller's hand, with the stated number as the most; they enter under their control.
 */
const PUT_UP_TO_FROM_HAND: Lowering<IrClause, Effects> = {
  head: 'putUpToFromHand',
  id: 'lower.put-up-to-from-hand',
  needs: ['effect:moveToZone', 'selector:choose'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    const tapped = arg(clause, 'tapped');
    if (card?.kind !== 'noun' || tapped?.kind !== 'flag') return failure(clause);
    const filter = lowerFilter(card);
    if (!filter.ok) return filter;
    const limit = amountArg(clause, 'limit', ctx);
    if (!limit.ok) return limit;
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: { kind: 'choose', filter: filter.value, count: limit.value, optional: true },
          to: 'battlefield',
          ...(tapped.value ? { tapped: true } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

export const DEATH_TOLL_C_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_PUT_ALL_HAND,
  LOOK_TAKE_ONE_GRAVEYARD,
  REVEAL_TAKE_ONE_GRAVEYARD,
  PUT_ANY_NUMBER_FROM_HAND,
  PUT_UP_TO_FROM_HAND,
];
