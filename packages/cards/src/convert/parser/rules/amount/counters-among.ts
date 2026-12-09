/**
 * Amount rule of Dimension X Pizzasaur: "the number of counters among permanents you control" said on its own (no "equal to" before it), as the limit of "with mana value less than or
 * equal to ...".
 */
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';
import { COUNTERS_AMONG } from './value';

const ID = 'amount.number-of-counters-among';

/**
 * `amount.number-of-counters-among`: "the number of counters among permanents you control", "the number of counters among creatures target player controls" (CR 122.1, 202.3, 608.2c: the
 * counters of every kind on the objects a group names, added together). The same amount `equal to ...` reads (the engine's `aggregate` of the stat `counters`), here bare, where the
 * mana value limit of a target reads it. Not read: "the number of counters" with no group, another word than "counters", "among" with no group.
 */
export const AMOUNT_NUMBER_OF_COUNTERS_AMONG = defineRule<IrAmount>({
  id: ID,
  family: 'amount',
  leading: ['the'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 202.3 (Mana Value)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'the number of counters among permanents you control',
    'the number of counters among creatures you control',
    'the number of counters among creatures target player controls',
  ],
  rejects: [
    'the number of counters',
    'the number of counters on permanents you control',
    'the number of counters among',
    'the number of +1/+1 counters among permanents you control',
    'the number of creatures among permanents you control',
    'equal to the number of counters among permanents you control',
  ],
  parse: COUNTERS_AMONG(ID),
});

export const COUNTERS_AMONG_AMOUNT_RULES = [AMOUNT_NUMBER_OF_COUNTERS_AMONG];
