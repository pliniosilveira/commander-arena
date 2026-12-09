/**
 * Lowerings of the instructions that exile a card with time counters and give it suspend (Kang Prime, Doom's Time Platform; CR 122.1, 702.62a): the counters are `addCounters` and the
 * suspend a permanent `grantKeyword`, both on the card the exile moved (`moved`, CR 400.7j), which the engine reads as the card is in exile.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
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

export const SUSPEND_GRANT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_TOP_UNTIL_TIME_SUSPEND,
  TIME_COUNTERS_SUSPEND,
];
