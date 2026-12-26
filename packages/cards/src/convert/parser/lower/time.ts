/** Lowerings of time travel and of the time counters of the Doctor Who cards (CR 701.56a, 702.62b). */
import type { IrClause } from '../ir/types';
import { amountArg, type Effects, failure } from './clauses';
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

export const TIME_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [TIME_TRAVEL];
