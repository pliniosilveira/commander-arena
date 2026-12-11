/**
 * "Waterbend {6}" (Avatar): pay the generic mana, each of which may be paid by tapping an untapped artifact or creature instead (CR text unavailable: the Scryfall rulings, unverified).
 * Read as a cost only; the engine runs it as the optional additional cost of a spell (CR 118.8).
 */
import { map, pattern } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { defineRule, node } from '../registry';

/**
 * `cost.waterbend`: "waterbend {6}" with a whole number of generic mana in one symbol. Not read: "waterbend {X}", "waterbend {W}", "waterbend {0}", "waterbend 6", "waterbend",
 * "waterbend {2}{2}", "waterbended {6}".
 */
export const COST_WATERBEND = defineRule<IrCost>({
  id: 'cost.waterbend',
  family: 'cost',
  leading: ['waterbend'],
  cites: ['CR 118.8 (Costs)'],
  examples: ['Waterbend {6}', 'waterbend {2}', 'Waterbend {10}'],
  rejects: [
    'Waterbend {X}',
    'Waterbend {W}',
    'Waterbend {0}',
    'Waterbend 6',
    'Waterbend',
    'Waterbend {2}{2}',
    'Waterbended {6}',
    'Waterbend {06}',
  ],
  parse: node<number, IrCost>(
    'cost.waterbend',
    map(pattern(/waterbend \{([1-9]\d*)\}(?![\p{L}\p{N}{])/iu), (m) => Number(m[1])),
    (amount) => ({ kind: 'waterbend', amount }),
  ),
});

export const WATERBEND_COST_RULES = [COST_WATERBEND];
