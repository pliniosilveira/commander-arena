/** Lowerings of time travel and of the time counters of the Doctor Who cards (CR 701.56a, 702.62b). */

import type { Effect, ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { amountArg, arg, type Effects, failure } from './clauses';
import { lowerFilter, objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/** `timeTravel` (CR 701.56a): choose what loses a time counter and what gains one; "three times" does it again. */
const TIME_TRAVEL: Lowering<IrClause, Effects> = {
  head: 'timeTravel',
  id: 'lower.time-travel',
  needs: ['effect:timeTravel'],
  lower(clause, ctx) {
    const times = amountArg(clause, 'times', ctx);
    if (!times.ok) return times;
    if (typeof times.value !== 'number' || times.value < 1) return failure(clause);
    return {
      ok: true,
      value: [
        times.value === 1 ? { kind: 'timeTravel' } : { kind: 'timeTravel', times: times.value },
      ],
      rule: clause.rule,
    };
  },
};

/** "Put a time counter on it for each suspended card you own and each other permanent you control with a time counter on it." (CR 702.62b): "it" is the permanent with the trigger. */
const TIME_COUNTER_FOR_SUSPENDED_AND_TIMED: Lowering<IrClause, Effects> = {
  head: 'timeCounterForSuspendedAndTimed',
  id: 'lower.time-counter-for-suspended-and-timed',
  needs: ['effect:addCounters', 'amount:suspendedCards', 'amount:countOf', 'amount:sum'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'addCounters',
          objects: { kind: 'this' },
          counter: 'time',
          count: {
            kind: 'sum',
            of: [
              { kind: 'suspendedCards' },
              {
                kind: 'countOf',
                filter: { controller: 'you', hasCounter: 'time', other: true },
              },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Target creature can't block this turn and becomes a Coward in addition to its other types until end of turn." (CR 509.1b, 205.1b). */
const CANT_BLOCK_AND_BECOMES_SUBTYPE: Lowering<IrClause, Effects> = {
  head: 'cantBlockAndBecomesSubtype',
  id: 'lower.cant-block-and-becomes-subtype',
  needs: ['effect:restrict', 'effect:setTypes'],
  lower(clause, ctx) {
    const target = arg(clause, 'target');
    const subtype = arg(clause, 'subtype');
    if (target?.kind !== 'noun' || subtype?.kind !== 'name') return failure(clause);
    // A type that is also the card's name (the Coward of "Coward // Killer") is written `~` in the normalized text.
    const word = subtype.name === '~' ? ctx.selfName : subtype.name;
    if (word === '') return failure(clause);
    const objects = objectSelectorOf(target, ctx);
    if (!objects.ok) return objects;
    if (objects.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'restrict',
          objects: objects.value,
          restriction: 'cantBlock',
          duration: 'untilEndOfTurn',
        },
        {
          kind: 'setTypes',
          objects: objects.value,
          subtypes: [word],
          additive: true,
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** Time counters on the cards just exiled, `count` each or as much as each card's mana value, then suspend for them (CR 122.1, 702.62a, 400.7). */
function timeAndSuspend(count: number | 'manaValue'): Effect[] {
  return [
    count === 'manaValue'
      ? {
          kind: 'addCounters',
          objects: { kind: 'moved' },
          counter: 'time',
          count: { kind: 'manaValueOf', of: { kind: 'eachObject' } },
          perObject: true,
        }
      : { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'time', count },
    {
      kind: 'grantKeyword',
      objects: { kind: 'moved' },
      keyword: { kind: 'suspend', count: 0, cost: [] },
      duration: 'permanent',
    },
  ];
}

const SUSPEND_FEATURES = ['effect:addCounters', 'effect:grantKeyword', 'selector:moved'] as const;

/** "Reveal cards from the top of your library until you reveal a nonland card with mana value 3 or greater. Exile that card with three time counters on it. ..." (Sibylline Soothsayer). */
const REVEAL_UNTIL_TIME_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'revealUntilTimeSuspend',
  id: 'lower.reveal-until-time-suspend',
  needs: ['effect:revealUntil', ...SUSPEND_FEATURES],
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
        { kind: 'revealUntil', filter: filter.value, put: 'exile' },
        ...timeAndSuspend(count.value),
      ],
      rule: clause.rule,
    };
  },
};

/** "Exile the top five cards of your library. For each nonland card exiled this way, put a number of time counters on that card equal to its mana value. ..." (a land has mana value 0, so it gets none and is not suspended). */
const EXILE_TOP_TIME_BY_MANA_VALUE: Lowering<IrClause, Effects> = {
  head: 'exileTopTimeByManaValue',
  id: 'lower.exile-top-time-by-mana-value',
  needs: ['effect:exileTop', 'amount:manaValueOf', ...SUSPEND_FEATURES],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    return {
      ok: true,
      value: [{ kind: 'exileTop', count: count.value }, ...timeAndSuspend('manaValue')],
      rule: clause.rule,
    };
  },
};

/** "Exile a card from your hand with a number of time counters on it equal to its mana value. If it doesn't have suspend, it gains suspend." */
const MAY_EXILE_HAND_TIME_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'mayExileHandCardTimeSuspend',
  id: 'lower.may-exile-hand-card-time-suspend',
  needs: ['effect:exileOwnHandCard', 'amount:manaValueOf', ...SUSPEND_FEATURES],
  lower(clause) {
    return {
      ok: true,
      value: [
        // A "you may" of the ability is the trigger's own choice, so the exile itself is as the words say.
        { kind: 'exileOwnHandCard', players: { kind: 'you' } },
        ...timeAndSuspend('manaValue'),
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Draw two cards, then you may exile a nonland card from your hand with a number of time counters on it equal to its mana value. Then target opponent does the same. Cards exiled this way that
 * don't have suspend gain suspend." The target opponent draws and exiles from their own hand; each exile gives its card the counters and suspend at once, which is the same as at the end.
 */
const DRAW_MAY_EXILE_HAND_BOTH: Lowering<IrClause, Effects> = {
  head: 'drawMayExileHandBothTimeSuspend',
  id: 'lower.draw-may-exile-hand-both',
  needs: ['effect:draw', 'effect:exileOwnHandCard', 'amount:manaValueOf', ...SUSPEND_FEATURES],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const opponent = `t${ctx.targets.length + 1}`;
    ctx.targets.push({ id: opponent, what: { kind: 'player', filter: 'opponent' } });
    const nonland: ObjectFilter = { zone: 'hand', notTypes: ['land'] };
    const half = (player: { kind: 'you' } | { kind: 'target'; id: string }): Effect[] => [
      { kind: 'draw', player, count: count.value },
      { kind: 'exileOwnHandCard', players: player, filter: nonland, optional: true },
      ...timeAndSuspend('manaValue'),
    ];
    return {
      ok: true,
      value: [...half({ kind: 'you' }), ...half({ kind: 'target', id: opponent })],
      rule: clause.rule,
    };
  },
};

/** "Exile the top three cards of your library. You may play those cards until end of turn. Put four time counters on each of those cards that has suspend." (Ecstatic Beauty). */
const EXILE_TOP_PLAY_TIME_ON_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'exileTopPlayTimeOnSuspend',
  id: 'lower.exile-top-play-time-on-suspend',
  needs: ['effect:exileTop', 'effect:mayPlay', 'effect:addCounters', 'selector:moved'],
  lower(clause, ctx) {
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    const time = amountArg(clause, 'time', ctx);
    if (!time.ok) return time;
    return {
      ok: true,
      value: [
        { kind: 'exileTop', count: count.value },
        { kind: 'mayPlay', objects: { kind: 'moved' }, lasts: 'endOfTurn' },
        {
          kind: 'addCounters',
          objects: { kind: 'moved' },
          counter: 'time',
          count: time.value,
          ifSuspend: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Choose a suspended card you own and remove that many time counters from it." (Amy Pond): as many as the combat damage that made the trigger; `validateCard` checks the trigger has damage. */
const REMOVE_THAT_MANY_TIME_FROM_SUSPENDED: Lowering<IrClause, Effects> = {
  head: 'removeThatManyTimeFromSuspended',
  id: 'lower.remove-that-many-time-from-suspended',
  needs: ['effect:removeSuspendedTime', 'amount:triggerDamage'],
  lower(clause) {
    return {
      ok: true,
      value: [{ kind: 'removeSuspendedTime', count: { kind: 'triggerDamage' } }],
      rule: clause.rule,
    };
  },
};

/** "Exile it with three time counters on it. It gains suspend." (Rory Williams): "it" is the spell of the cast trigger. */
const EXILE_SELF_SPELL_TIME_SUSPEND: Lowering<IrClause, Effects> = {
  head: 'exileSelfSpellTimeSuspend',
  id: 'lower.exile-self-spell-time-suspend',
  needs: ['effect:exile', ...SUSPEND_FEATURES],
  lower(clause, ctx) {
    // "it" is bound to the spell of its own cast trigger.
    const target = arg(clause, 'target');
    if (target?.kind !== 'noun' || target.det !== 'triggerSubject' || !ctx.selfCast) {
      return failure(clause);
    }
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (typeof count.value !== 'number' || count.value < 1) return failure(clause);
    return {
      ok: true,
      value: [
        { kind: 'exile', objects: { kind: 'triggerSubject' } },
        ...timeAndSuspend(count.value),
      ],
      rule: clause.rule,
    };
  },
};

/** "You may cast a spell with suspend from your hand. If you do, pay its suspend cost rather than its mana cost." (The Face of Boe): the choice and the cost are the engine's. */
const CAST_SUSPEND_CARD: Lowering<IrClause, Effects> = {
  head: 'castSuspendCard',
  id: 'lower.cast-suspend-card',
  needs: ['effect:castFree', 'ability:castSuspendCost'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'castFree',
          objects: { kind: 'choose', filter: { zone: 'hand', notTypes: ['land'] } },
          suspendCost: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Choose a counter on target permanent or suspended card. Remove that counter ... or put another of those counters on it." (Clockspinning): one target of two zones. */
const CHANGE_COUNTER_ON_PERMANENT_OR_SUSPENDED: Lowering<IrClause, Effects> = {
  head: 'changeCounterOnPermanentOrSuspended',
  id: 'lower.change-counter-on-permanent-or-suspended',
  needs: ['effect:changeChosenCounter', 'selector:permanentOrSuspendedCard'],
  lower(clause, ctx) {
    const id = `t${ctx.targets.length + 1}`;
    ctx.targets.push({ id, what: { kind: 'permanentOrSuspendedCard' } });
    return {
      ok: true,
      value: [{ kind: 'changeChosenCounter', on: { kind: 'target', id } }],
      rule: clause.rule,
    };
  },
};

export const TIME_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  TIME_TRAVEL,
  TIME_COUNTER_FOR_SUSPENDED_AND_TIMED,
  CANT_BLOCK_AND_BECOMES_SUBTYPE,
  REVEAL_UNTIL_TIME_SUSPEND,
  EXILE_TOP_TIME_BY_MANA_VALUE,
  MAY_EXILE_HAND_TIME_SUSPEND,
  DRAW_MAY_EXILE_HAND_BOTH,
  EXILE_TOP_PLAY_TIME_ON_SUSPEND,
  REMOVE_THAT_MANY_TIME_FROM_SUSPENDED,
  EXILE_SELF_SPELL_TIME_SUSPEND,
  CAST_SUSPEND_CARD,
  CHANGE_COUNTER_ON_PERMANENT_OR_SUSPENDED,
];
