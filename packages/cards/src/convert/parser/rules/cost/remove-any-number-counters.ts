/**
 * Cost of Mage-Ring Network (Eldrazi Unbound deck): "Remove any number of storage counters from ~" (CR 118.3, 122.1, 107.1b, 605.3b).
 */
import { literal, map, pattern, sequence } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `cost.remove-any-number-counters`: "Remove any number of storage counters from ~" (CR 118.3: a cost; CR 122.1: counters on the permanent; CR 107.1b: "any number" lets the
 * player choose a number, here from none to all of them; CR 605.3b: a mana ability uses no stack to announce one, so the player chooses as it is activated). The counters come off the
 * permanent with the ability, of the one kind the text names, and how many came off is what "for each storage counter removed this way" counts. The engine's
 * `removeCountersAnyNumber`, only in a mana ability whose mana is made for each counter (`lower/activated.ts`). Not read: a count ("two", "X", "all"), no kind ("Remove any number of
 * counters"), another permanent ("from target creature", "from among"), the singular noun, "up to".
 */
export const COST_REMOVE_ANY_NUMBER_COUNTERS = defineRule<IrCost>({
  id: 'cost.remove-any-number-counters',
  family: 'cost',
  leading: ['remove'],
  cites: [
    'CR 118.3 (Costs)',
    'CR 122.1 (Counters)',
    'CR 107.1b (Numbers and Symbols)',
    'CR 605.3b (Mana Abilities)',
  ],
  examples: [
    'Remove any number of storage counters from ~',
    'Remove any number of charge counters from ~',
    'Remove any number of +1/+1 counters from ~',
  ],
  rejects: [
    'Remove any number of counters from ~',
    'Remove any number of storage counter from ~',
    'Remove any number of storage counters from target artifact',
    'Remove any number of storage counters from among artifacts you control',
    'Remove any number of storage counters from a land you control',
    'Remove up to three storage counters from ~',
    'Remove two storage counters from ~',
    'Remove X storage counters from ~',
    'Remove all storage counters from ~',
  ],
  parse: (ctx, pos) =>
    map(
      spanned(
        sequence(
          literal('remove any number of '),
          pattern(/[+-]\d+\/[+-]\d+|(?!counters?(?![\p{L}\p{N}]))[a-z]+/iu),
          pattern(/ counters from ~(?![\p{L}\p{N}])/iu),
        ),
      ),
      ({ value, span }): IrCost => ({
        kind: 'removeCountersAnyNumber',
        counter: value[1][0].toLowerCase(),
        span,
        rule: 'cost.remove-any-number-counters',
      }),
    )(ctx, pos),
});

export const REMOVE_ANY_NUMBER_COUNTERS_COST_RULES = [COST_REMOVE_ANY_NUMBER_COUNTERS];
