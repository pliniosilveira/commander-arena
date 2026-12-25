/**
 * Effect rule of Reverse the Sands (issue 226).
 *
 * - `effect.redistribute-life-totals`: "Redistribute any number of players' life totals." (CR 119.5, 119.7, 119.8): the engine's `redistributeLifeTotals`. Not read: a number of
 *   players, "your opponents'", another verb or more words after it.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.redistribute-life-totals';

export const EFFECT_REDISTRIBUTE_LIFE_TOTALS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['redistribute'],
  cites: ['CR 119.5 (Life)', 'CR 119.7 (Life)', 'CR 119.8 (Life)'],
  examples: [
    "redistribute any number of players' life totals",
    'Redistribute any number of players’ life totals',
  ],
  rejects: [
    "redistribute any number of players' life total",
    "redistribute any number of opponents' life totals",
    "redistribute two players' life totals",
    "exchange any number of players' life totals",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`redistribute any number of players['’] life totals${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'redistributeLifeTotals', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

export const REDISTRIBUTE_LIFE_EFFECT_RULES = [EFFECT_REDISTRIBUTE_LIFE_TOTALS];
