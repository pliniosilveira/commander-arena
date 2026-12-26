/** Lowerings of time travel and of the time counters of the Doctor Who cards (CR 701.56a, 702.62b). */
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { objectSelectorOf } from './nouns';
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

export const TIME_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  TIME_TRAVEL,
  TIME_COUNTER_FOR_SUSPENDED_AND_TIMED,
  CANT_BLOCK_AND_BECOMES_SUBTYPE,
];
