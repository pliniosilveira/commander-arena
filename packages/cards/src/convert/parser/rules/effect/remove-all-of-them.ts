/**
 * `effect.remove-all-of-them`: "remove all of them" (Replicating Ring; CR 122.1, 122.2, 608.2c): every counter of the kind a count before it named ("if it has eight or more night counters
 * on it") comes off the permanent that count was about. The lowering is `lower/remove-all-of-them.ts`, which reads the kind and the permanent from the count and refuses the words with no
 * count before them. Not read: "remove all of those counters", "remove them", "remove one of them", "remove all of it".
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.remove-all-of-them';

export const EFFECT_REMOVE_ALL_OF_THEM = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['remove'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 122.2 (Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['remove all of them'],
  rejects: [
    'remove all of those counters',
    'remove them',
    'remove one of them',
    'remove all of it',
    'remove all of them from it',
    'remove all of the',
  ],
  parse: single(ID, spanned(pattern(/remove all of them(?![\p{L}\p{N}])(?! from\b)/iu)), () => ({
    verb: 'removeAllOfThem',
    args: {},
  })),
});

export const REMOVE_ALL_OF_THEM_EFFECT_RULES = [EFFECT_REMOVE_ALL_OF_THEM];
