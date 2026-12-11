/**
 * Lowering of "Reveal the top five cards of your library. You may put a creature or enchantment card from among them into your hand. Put the rest into your graveyard."
 * (Commune with the Gods, Satyr Wayfinder, Vessel of Nascency, Malevolent Rumble; D-396, CR 701.20a): the engine's `lookAtTop` with `revealAll`, the controller's own library,
 * one card of the kind at most, put into the hand, the rest into the graveyard. The kind describes a card in a library: no zone or controller.
 */
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const REVEAL_TAKE: Lowering<IrClause, Effects> = {
  head: 'revealTake',
  id: 'lower.reveal-take',
  needs: ['effect:lookAtTop'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const take = arg(clause, 'take');
    if (take?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(take);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: {
            filter: filter.value,
            max: 1,
            // Issue 102 (Shigeki, Jukai Visionary): "onto the battlefield tapped".
            ...(arg(clause, 'tapped') === undefined
              ? {}
              : { to: 'battlefield' as const, tapped: true as const }),
          },
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal the top six cards of your library. You may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand. Put the rest on
 * the bottom of your library in a random order." (Bounty of Skemfar, CR 701.20a, 608.2d): the engine's `lookAtTop` with `revealAll`: up to one card of the first kind onto the battlefield tapped, and
 * up to one card of the second kind from those left into the hand (`take.alsoHand`), the rest on the bottom in a random order.
 */
const REVEAL_TAKE_TWO: Lowering<IrClause, Effects> = {
  head: 'revealTakeTwo',
  id: 'lower.reveal-take-two',
  needs: ['effect:lookAtTop', 'ability:lookTakeAlsoHand'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const take = arg(clause, 'take');
    const also = arg(clause, 'alsoHand');
    if (take?.kind !== 'noun' || also?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(take);
    if (!filter.ok) return filter;
    const alsoFilter = lowerFilter(also);
    if (!alsoFilter.ok) return alsoFilter;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: {
            filter: filter.value,
            max: 1,
            to: 'battlefield',
            tapped: true,
            alsoHand: alsoFilter.value,
          },
          rest: 'bottomRandom',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal the top six cards of your library. You may put a permanent card from among them onto the battlefield with an indestructible counter on it. You may put a permanent card from
 * among them into your hand. Put the rest into your graveyard." (Wakanda Forever!, CR 701.20a, 608.2d, 122.1b, 122.6): the engine's `lookAtTop` with `revealAll`: up to one card of the
 * first kind onto the battlefield with a keyword counter put on as it enters, and up to one card of the second kind from those left into the hand (`take.alsoHand`), the rest into the
 * graveyard.
 */
const REVEAL_TAKE_COUNTER_HAND: Lowering<IrClause, Effects> = {
  head: 'revealTakeCounterHand',
  id: 'lower.reveal-take-counter-hand',
  needs: ['effect:lookAtTop', 'ability:lookTakeAlsoHand'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const take = arg(clause, 'take');
    const also = arg(clause, 'alsoHand');
    const counter = arg(clause, 'counter');
    if (take?.kind !== 'noun' || also?.kind !== 'noun' || counter?.kind !== 'name') {
      return failure(clause);
    }
    const filter = lowerFilter(take);
    if (!filter.ok) return filter;
    const alsoFilter = lowerFilter(also);
    if (!alsoFilter.ok) return alsoFilter;
    return {
      ok: true,
      value: [
        {
          kind: 'lookAtTop',
          count: count.value,
          revealAll: true,
          take: {
            filter: filter.value,
            max: 1,
            to: 'battlefield',
            withCounters: { counter: counter.name, count: 1 },
            alsoHand: alsoFilter.value,
          },
          rest: 'graveyard',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const REVEAL_TAKE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_TAKE,
  REVEAL_TAKE_TWO,
  REVEAL_TAKE_COUNTER_HAND,
];
