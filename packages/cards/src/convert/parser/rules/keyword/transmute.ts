/**
 * Keyword rule of Transmute (CR 702.53a): "Transmute {1}{U}{U}".
 */
import { literal, map, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/**
 * `keyword.transmute`: "Transmute {1}{U}{U}" (an activated ability that works from the hand: pay the cost and discard the card, search the library for a card with the same mana value,
 * at sorcery speed). The line is the cost and nothing else; the discard, the search and the timing are the engine's. A plain mana cost without {X}. Not read: another kind of cost, a second
 * transmute on one line, other words on the line.
 */
export const KEYWORD_TRANSMUTE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.transmute',
  family: 'keyword',
  leading: ['transmute'],
  cites: ['CR 702.53a (Transmute)'],
  examples: ['Transmute {1}{U}{U}', 'Transmute {B}', 'transmute {2}{B}{B}'],
  rejects: [
    'Transmute',
    'Transmute {X}',
    'Transmute {U/B}',
    'Transmute—Pay 2 life.',
    'Transmute {1}{U}{U}.',
    'Transmute {1}{U}{U}, flying',
    'Transmute {1}{U}{U} {1}',
    'Transmute {1}{U}{U}, transmute {2}',
    'Flying, transmute {1}{U}{U}',
    'Transmutes {1}{U}{U}',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.transmute',
      map(sequence(literal('transmute '), MANA_COST), ([, cost]): readonly IrCost[] => [cost]),
      (cost) => ({ kind: 'keyword', name: 'transmute', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const TRANSMUTE_KEYWORD_RULES = [KEYWORD_TRANSMUTE];
