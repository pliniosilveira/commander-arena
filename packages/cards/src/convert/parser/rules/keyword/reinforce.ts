/**
 * Keyword rule of Reinforce (CR 702.77a): "Reinforce 3—{3}{G}".
 */
import { literal, map, sequence } from '../../combinators';
import type { IrAmount, IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';
import { CREW_POWER } from './ward-crew';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/**
 * `keyword.reinforce`: "Reinforce 3—{3}{G}" ("[Cost], Discard this card: Put N +1/+1 counters on target creature.", from the hand). The line is the number and the cost and nothing
 * else; the discard, the target and the counters are the engine's. A whole number and a plain mana cost. Not read: an {X}, another kind of cost, other words on the line.
 */
export const KEYWORD_REINFORCE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.reinforce',
  family: 'keyword',
  leading: ['reinforce'],
  cites: ['CR 702.77a (Reinforce)'],
  examples: ['Reinforce 3—{3}{G}', 'Reinforce 1—{G}', 'reinforce 2—{1}{W}'],
  rejects: [
    'Reinforce',
    'Reinforce 3',
    'Reinforce {3}{G}',
    'Reinforce 3 {3}{G}',
    'Reinforce 0—{G}',
    'Reinforce X—{X}{W}{W}',
    'Reinforce 3—{X}{G}',
    'Reinforce 3—Pay 2 life.',
    'Reinforce 3—{3}{G}.',
    'Reinforce 3—{3}{G}, flying',
    'Reinforced 3—{3}{G}',
  ],
  parse: map(
    node<{ count: IrAmount; cost: IrCost }, IrKeyword>(
      'keyword.reinforce',
      map(
        sequence(literal('reinforce '), CREW_POWER, literal('—'), MANA_COST),
        ([, count, , cost]) => ({ count, cost }),
      ),
      ({ count, cost }) => ({ kind: 'keyword', name: 'reinforce', params: [count], cost: [cost] }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const REINFORCE_KEYWORD_RULES = [KEYWORD_REINFORCE];
