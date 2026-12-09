/**
 * Keyword rule of the Teenage Mutant Ninja Turtles deck: Squad (Endless Foot Assault, Roadkill Rodney, CR 702.157a).
 */
import { literal, map, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/**
 * `keyword.squad`: "Squad {1}{W}" (CR 702.157a: "As an additional cost to cast this spell, you may pay [cost] any number of times" and "When this creature enters, if its squad cost
 * was paid, create a token that's a copy of it for each time its squad cost was paid"). The line is the cost and nothing else; the question while casting and the enters trigger are
 * the engine's. A plain mana cost without {X}. Not read: a cost of another kind after an em dash, a second squad on one line, other words on the line.
 */
export const KEYWORD_SQUAD = defineRule<readonly IrKeyword[]>({
  id: 'keyword.squad',
  family: 'keyword',
  leading: ['squad'],
  cites: ['CR 702.157a (Squad)', 'CR 601.2b (Casting Spells)', 'CR 118.8 (Costs)'],
  examples: ['Squad {1}{W}', 'Squad {3}', 'squad {2}', 'Squad {1}{W}{W}'],
  rejects: [
    'Squad',
    'Squad {X}',
    'Squad—Pay 2 life.',
    'Squad {2}.',
    'Squad {2}, haste',
    'Squad {2} {1}',
    'Squad {2}, squad {1}',
    'Squads {2}',
    'First strike, squad {1}',
    'Offspring {2}',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.squad',
      map(sequence(literal('squad '), MANA_COST), ([, cost]): readonly IrCost[] => [cost]),
      (cost) => ({ kind: 'keyword', name: 'squad', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const SQUAD_KEYWORD_RULES = [KEYWORD_SQUAD];
