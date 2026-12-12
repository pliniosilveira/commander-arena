/**
 * Keyword rule of Outlast (CR 702.107a): "Outlast {W}".
 */
import { literal, map, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/**
 * `keyword.outlast`: "Outlast {W}" (an activated ability of the battlefield: pay the cost and tap the creature, put a +1/+1 counter on it,
 * at sorcery speed). The line is the cost and nothing else; the tap, the counter and the timing are the engine's. A plain mana cost without {X}. Not read: another kind of cost, a second
 * outlast on one line, other words on the line.
 */
export const KEYWORD_OUTLAST = defineRule<readonly IrKeyword[]>({
  id: 'keyword.outlast',
  family: 'keyword',
  leading: ['outlast'],
  cites: ['CR 702.107a (Outlast)'],
  examples: ['Outlast {W}', 'Outlast {G}', 'outlast {1}{W}'],
  rejects: [
    'Outlast',
    'Outlast {X}',
    'Outlast {U/B}',
    'Outlast—Pay 2 life.',
    'Outlast {W}.',
    'Outlast {W}, flying',
    'Outlast {W} {1}',
    'Outlast {W}, outlast {2}',
    'Flying, outlast {W}',
    'Outlasts {W}',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.outlast',
      map(sequence(literal('outlast '), MANA_COST), ([, cost]): readonly IrCost[] => [cost]),
      (cost) => ({ kind: 'keyword', name: 'outlast', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const OUTLAST_KEYWORD_RULES = [KEYWORD_OUTLAST];
