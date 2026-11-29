/**
 * Cost of Geometric Nexus (Quantum Quandrix deck): "Remove all charge counters from ~" (CR 118.3, 122.1, 602.2b).
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `cost.remove-all-counters`: "Remove all charge counters from ~", "Remove all +1/+1 counters from ~" (CR 118.3: the cost is paid all the same when there are none; CR 122.1:
 * counters on permanents; CR 602.2b: paid as the ability is activated). Every counter of the named kind comes off the permanent with the ability, and how many came off is
 * what "the number of charge counters removed this way" reads. The engine's `removeAllCounters` cost, the cost of an ordinary activated ability. Not read: a count ("two", "X",
 * "any number"), no kind ("Remove all counters"), another permanent ("from target creature", "from among"), the singular noun.
 */
export const COST_REMOVE_ALL_COUNTERS = defineRule<IrCost>({
  id: 'cost.remove-all-counters',
  family: 'cost',
  leading: ['remove'],
  cites: ['CR 118.3 (Costs)', 'CR 122.1 (Counters)', 'CR 602.2b (Activating Activated Abilities)'],
  examples: ['Remove all charge counters from ~', 'Remove all +1/+1 counters from ~'],
  rejects: [
    'Remove all counters from ~',
    'Remove all charge counter from ~',
    'Remove two charge counters from ~',
    'Remove X charge counters from ~',
    'Remove any number of charge counters from ~',
    'Remove all charge counters from target artifact',
    'Remove all charge counters from among artifacts you control',
    'Remove all charge counters from a creature you control',
  ],
  parse: (ctx, pos) =>
    map(
      spanned(
        sequence(
          literal('remove all '),
          pattern(/[+-]\d+\/[+-]\d+|(?!counters?(?![\p{L}\p{N}]))[a-z]+/iu),
          pattern(/ counters from ~(?![\p{L}\p{N}])/iu),
        ),
      ),
      ({ value, span }): IrCost => ({
        kind: 'removeAllCounters',
        counter: value[1][0].toLowerCase(),
        span,
        rule: 'cost.remove-all-counters',
      }),
    )(ctx, pos),
});

export const REMOVE_ALL_COUNTERS_COST_RULES = [COST_REMOVE_ALL_COUNTERS];
