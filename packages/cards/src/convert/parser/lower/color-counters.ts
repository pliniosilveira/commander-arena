/**
 * Lowering of Jared Carthalion's "For each of them, put a number of +1/+1 counters on it equal to the number of colors it is." (CR 105.2, 122.6, 608.2c): the engine's `addCounters` of
 * the objects the sentence before named, with `perObject` and the amount `colorsOf` of each object.
 */
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure } from './clauses';
import type { Lowering } from './types';

const ADD_COUNTERS_PER_COLOR: Lowering<IrClause, Effects> = {
  head: 'addCountersPerColor',
  id: 'lower.add-counters-per-color',
  needs: ['effect:addCounters', 'amount:colorsOf', 'selector:eachObject'],
  lower(clause, ctx) {
    const counter = arg(clause, 'counter');
    if (counter?.kind !== 'counterSpec') return failure(clause);
    return eachObject(clause, ctx, (objects) => ({
      kind: 'addCounters',
      objects,
      counter: counter.name,
      count: { kind: 'colorsOf', of: { kind: 'eachObject' } },
      perObject: true,
    }));
  },
};

export const COLOR_COUNTERS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  ADD_COUNTERS_PER_COLOR,
];
