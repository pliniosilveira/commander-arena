/**
 * Effect rule of Bold Plagiarist: "they put the same number and kind of counters on ~" (CR 122.6): the counters of the `countersAdded` event that triggered the ability.
 */
import { literal } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.put-same-counters';

/**
 * `effect.put-same-counters`: "they put the same number and kind of counters on ~". The permanent with the ability gets as many counters of the kind the trigger event put on.
 * Only on `~`: another object is a different instruction. The engine's `addCounters` with `counterOfTrigger`.
 */
export const EFFECT_PUT_SAME_COUNTERS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['they'],
  cites: ['CR 122.6 (Counters)', 'CR 603.3d (Handling Triggered Abilities)'],
  examples: ['they put the same number and kind of counters on ~'],
  rejects: [
    'they put the same number and kind of counters on',
    'they put the same number of counters on ~',
    'they put the same kind of counters on ~',
    'they put the same number and kind of counters on it',
    'they put the same number and kind of counters on target creature',
    'you put the same number and kind of counters on ~',
  ],
  parse: single(ID, literal('they put the same number and kind of counters on ~'), () => ({
    verb: 'putSameCounters',
    args: {},
  })),
});

export const SAME_COUNTERS_EFFECT_RULES = [EFFECT_PUT_SAME_COUNTERS].map(quietly);
