/**
 * Lowerings of the instructions that exile a card with time counters and give it suspend (Kang Prime, Doom's Time Platform; CR 122.1, 702.62a): the counters are `addCounters` and the
 * suspend a permanent `grantKeyword`, both on the card the exile moved (`moved`, CR 400.7j), which the engine reads as the card is in exile.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerFilter, objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * What follows an exile that names the card exiled `moved`: the time counters, then suspend. "If it doesn't have suspend" needs no test of its own: the engine has one suspend for a card
 * however many it was given, so giving it to a card that has it changes nothing.
 */
function timeCountersAndSuspend(count: number): Effect[] {
  return [
    { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'time', count },
    {
      kind: 'grantKeyword',
      objects: { kind: 'moved' },
      keyword: { kind: 'suspend', count: 0, cost: [] },
      duration: 'permanent',
    },
  ];
}

const FEATURES = ['effect:addCounters', 'effect:grantKeyword', 'selector:moved'] as const;

/** "Exile cards from the top of your library until you exile a nonland card. Put two time counters on that card. If it doesn't have suspend, it gains suspend." */
const EXILE_TOP_UNTIL_TIME_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'exileTopUntilTimeSuspend',
  id: 'lower.exile-top-until-time-suspend',
  needs: ['effect:exileUntilFound', ...FEATURES],
  lower(clause, ctx) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter({ ...card, filter: withoutZone(card.filter) });
    if (!filter.ok) return filter;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (typeof count.value !== 'number' || count.value < 1) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'exileUntilFound',
          players: { kind: 'you' },
          filter: filter.value,
          onlyFound: true,
        },
        ...timeCountersAndSuspend(count.value),
      ],
      rule: clause.rule,
    };
  },
};

/** "... with two time counters on it. If it doesn't have suspend, it gains suspend.": after the exile of a target of the text, which `moved` names once it is exiled. */
const TIME_COUNTERS_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'timeCountersSuspend',
  id: 'lower.time-counters-suspend',
  needs: [...FEATURES],
  lower(clause, ctx) {
    if (ctx.exiledRef === null || ctx.exiledRef === 'self') return failure(clause);
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (typeof count.value !== 'number' || count.value < 1) return failure(clause);
    return { ok: true, value: timeCountersAndSuspend(count.value), rule: clause.rule };
  },
};

/**
 * "You may exile it and put three time counters on it. If you do, exile up to one target creature and put three time counters on it. Each card exiled this way that doesn't have suspend gains
 * suspend." (CR 122.1, 702.62a, 603.10a): the card the permanent became (`thisCard`) is exiled, with the counters and suspend, if the controller wants it; then, only if they did (`didPrevious`),
 * the target. Each card exiled gets the counters and suspend right after its own exile, which is the same as at the end: the cards stay in exile, and a card that was not exiled gets nothing.
 */
const MAY_EXILE_IT_AND_TARGET_TIME_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'mayExileItAndTargetTimeSuspend',
  id: 'lower.may-exile-it-and-target-time-suspend',
  needs: ['effect:exile', 'selector:thisCard', ...FEATURES],
  // The "you may" is the triggered ability's own offer (CR 603.5): it asks once for the whole ability.
  acceptsOptional: true,
  lower(clause, ctx) {
    const target = arg(clause, 'target');
    if (target?.kind !== 'noun' || !ctx.itIsCard) return failure(clause);
    const own = amountArg(clause, 'own', ctx);
    if (!own.ok) return own;
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (
      typeof own.value !== 'number' ||
      own.value < 1 ||
      typeof count.value !== 'number' ||
      count.value < 1
    ) {
      return failure(clause);
    }
    const objects = objectSelectorOf(target, ctx);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [
        { kind: 'exile', objects: { kind: 'thisCard' } },
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: {
            kind: 'sequence',
            effects: [
              ...timeCountersAndSuspend(own.value),
              { kind: 'exile', objects: objects.value },
              ...timeCountersAndSuspend(count.value),
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "When ~ dies, exile it with three time counters on it and it gains suspend." (Epochrasite, CR 122.1, 702.62a, 603.10a): the card the permanent became (`thisCard`) is exiled; when it
 * was (`didPrevious`: not when it had already left the graveyard, CR 400.7), it gets the counters and suspend.
 */
const EXILE_IT_TIME_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'exileItTimeSuspend',
  id: 'lower.exile-it-time-suspend',
  needs: ['effect:exile', 'selector:thisCard', 'condition:didPrevious', ...FEATURES],
  lower(clause, ctx) {
    if (!ctx.itIsCard) return failure(clause);
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (typeof count.value !== 'number' || count.value < 1) return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'exile', objects: { kind: 'thisCard' } },
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: { kind: 'sequence', effects: timeCountersAndSuspend(count.value) },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Put four time counters on the exiled card. If it doesn't have suspend, it gains suspend." (Jhoira of the Ghitu, CR 122.1, 702.62a, 400.7): in an ordinary activated ability whose cost
 * exiled a card, the card the cost exiled (`moved`, as it is in exile) gets the counters and suspend.
 */
const TIME_COUNTERS_EXILED_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'timeCountersExiledSuspend',
  id: 'lower.time-counters-exiled-suspend',
  needs: [...FEATURES],
  lower(clause, ctx) {
    if (!ctx.activatedBody || !ctx.costExiles) return failure(clause);
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (typeof count.value !== 'number' || count.value < 1) return failure(clause);
    return { ok: true, value: timeCountersAndSuspend(count.value), rule: clause.rule };
  },
};

export const SUSPEND_GRANT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  TIME_COUNTERS_EXILED_SUSPEND,
  EXILE_IT_TIME_SUSPEND,
  MAY_EXILE_IT_AND_TARGET_TIME_SUSPEND,
  EXILE_TOP_UNTIL_TIME_SUSPEND,
  TIME_COUNTERS_SUSPEND,
];
