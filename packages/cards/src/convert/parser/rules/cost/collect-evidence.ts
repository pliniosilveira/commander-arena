/**
 * "Collect evidence 8" (Murders at Karlov Manor, CR 701.59a): exile any number of cards from your graveyard with total mana value 8 or greater. Read as a cost only; the engine runs it
 * as the optional additional cost of a spell (CR 118.8, 701.59c).
 */
import { map, pattern } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { defineRule, node } from '../registry';

/**
 * `cost.collect-evidence`: "collect evidence 8" with a whole number of at least 1. Not read: "collect evidence X", "collect evidence 0", "collect evidence", "collect evidence {8}",
 * "collected evidence 8", "collect evidence 08".
 */
export const COST_COLLECT_EVIDENCE = defineRule<IrCost>({
  id: 'cost.collect-evidence',
  family: 'cost',
  leading: ['collect'],
  cites: ['CR 701.59a (Collect Evidence)', 'CR 118.8 (Costs)'],
  examples: ['Collect evidence 8', 'collect evidence 3', 'Collect evidence 10'],
  rejects: [
    'Collect evidence X',
    'Collect evidence 0',
    'Collect evidence',
    'Collect evidence {8}',
    'Collected evidence 8',
    'Collect evidence 08',
    'Collect evidence 8.5',
  ],
  parse: node<number, IrCost>(
    'cost.collect-evidence',
    map(pattern(/collect evidence ([1-9]\d*)(?![\p{L}\p{N}{]|\.\d)/iu), (m) => Number(m[1])),
    (amount) => ({ kind: 'collectEvidence', amount }),
  ),
});

export const COLLECT_EVIDENCE_COST_RULES = [COST_COLLECT_EVIDENCE];
