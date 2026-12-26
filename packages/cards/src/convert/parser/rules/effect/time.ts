/**
 * Effect rules of time travel and the cards of the Doctor Who time counters (CR 701.56a, 702.62b).
 *
 * - `effect.time-travel`: "Time travel." and "Time travel three times." The reminder text is stripped before the parser reads.
 */
import { choice, literal, map, pattern, sequence } from '../../combinators';
import { positiveCount } from '../amount/index';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause, single } from './operands';

const TIME_ID = 'effect.time-travel';

export const EFFECT_TIME_TRAVEL = defineRule<Clauses>({
  id: TIME_ID,
  family: 'effect',
  leading: ['time'],
  cites: ['CR 701.56a (Time Travel)', 'CR 122.1 (Counters)'],
  examples: ['time travel', 'time travel three times', 'time travel twice'],
  rejects: ['time travels', 'time travel it', 'time travel X times', 'time travel target creature'],
  parse: single(
    TIME_ID,
    choice(
      map(
        sequence(literal('time travel '), spanned(positiveCount), literal(' times')),
        ([, times]) => times.value,
      ),
      map(spanned(pattern(new RegExp(`time travel twice${BOUNDARY}`, 'iu'))), () => 2),
      map(
        spanned(pattern(new RegExp(`time travel${BOUNDARY}(?! (?:it|X|target))`, 'iu'))),
        () => 1,
      ),
    ),
    (times) => ({
      verb: 'timeTravel',
      args: {
        times: { kind: 'number', value: times, span: { start: 0, end: 0 } },
      },
    }),
  ),
});

export const TIME_EFFECT_RULES = [EFFECT_TIME_TRAVEL];
