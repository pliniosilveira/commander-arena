/**
 * Keyword rule of Fortify (CR 702.67a, unverified: the CR text is not in the repository): "Fortify {3}".
 */
import { literal, map, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/**
 * `keyword.fortify`: "Fortify {3}" ("[Cost]: Attach this permanent to target land you control. Activate only as a sorcery.", the land-side twin of Equip). The line is the cost and
 * nothing else; the target, the attachment and the timing are the engine's. A plain mana cost without {X}. Not read: another kind of cost, a second fortify on one line, other words on
 * the line.
 */
export const KEYWORD_FORTIFY = defineRule<readonly IrKeyword[]>({
  id: 'keyword.fortify',
  family: 'keyword',
  leading: ['fortify'],
  cites: ['CR 702.67a (Fortify)'],
  examples: ['Fortify {3}', 'Fortify {1}{W}', 'fortify {2}'],
  rejects: [
    'Fortify',
    'Fortify {X}',
    'Fortify {W/U}',
    'Fortify—Pay 2 life.',
    'Fortify {3}.',
    'Fortify {3}, flying',
    'Fortify {3} {1}',
    'Fortify {3}, fortify {2}',
    'Flying, fortify {3}',
    'Fortifies {3}',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.fortify',
      map(sequence(literal('fortify '), MANA_COST), ([, cost]): readonly IrCost[] => [cost]),
      (cost) => ({ kind: 'keyword', name: 'fortify', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const FORTIFY_KEYWORD_RULES = [KEYWORD_FORTIFY];
