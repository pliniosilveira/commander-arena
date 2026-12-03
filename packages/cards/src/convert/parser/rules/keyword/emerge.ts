/**
 * `keyword.emerge`: "Emerge {5}{U}{U}" (CR 702.119a: "You may cast this spell by paying [cost] and sacrificing a creature rather than paying its mana cost" and "If you chose to
 * pay this spell's emerge cost, its total cost is reduced by an amount of generic mana equal to the sacrificed creature's mana value"; Elder Deep-Fiend, issue 115). The engine's
 * alternative cost `sacrificePermanents` of one creature with `reduceByManaValue`; the engine asks for the creature as the cost is announced (CR 702.119c). A plain mana cost; an
 * {X} or a hybrid symbol is not read, and neither is "Emerge from [quality]" (CR 702.119b). The reminder text in parentheses is dropped before the line is read.
 */
import type { IrKeyword } from '../../ir/types';
import { defineRule } from '../registry';
import { altCostKeyword } from './alt-costs';

export const KEYWORD_EMERGE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.emerge',
  family: 'keyword',
  leading: ['emerge'],
  cites: ['CR 702.119a (Emerge)', 'CR 702.119c (Emerge)', 'CR 118.9 (Alternative Costs)'],
  examples: ['Emerge {5}{U}{U}', 'Emerge {6}{G}', 'emerge {2}{B}'],
  rejects: [
    'Emerge',
    'Emerge {X}{U}',
    'Emerge {W/U}',
    'Emerge {5}{U}{U}.',
    'Emerge from artifact {5}{U}',
    'Emerge—Sacrifice a creature.',
    'Emerged {2}',
    'Evoke {2}{U}',
  ],
  parse: altCostKeyword('keyword.emerge', 'emerge'),
});

export const EMERGE_RULES = [KEYWORD_EMERGE];
