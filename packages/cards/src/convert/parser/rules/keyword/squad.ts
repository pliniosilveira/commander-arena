/**
 * Keyword rule of the Teenage Mutant Ninja Turtles deck: Squad (Endless Foot Assault, Roadkill Rodney, CR 702.157a).
 */
import { literal, map, optional, separatedBy1, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/** "Squad—{1}, Discard a card.", "Squad—Exile four cards from your graveyard.": one or more costs after an em dash, the line ending like a sentence. */
const DASH_COSTS = map(
  sequence(
    literal('squad—'),
    separatedBy1(family<IrCost>('cost'), literal(', ')),
    optional(literal('.'), null),
  ),
  ([, costs]): readonly IrCost[] => costs,
);
const PLAIN_COST = map(sequence(literal('squad '), MANA_COST), ([, cost]): readonly IrCost[] => [
  cost,
]);

/**
 * `keyword.squad`: "Squad {1}{W}" (CR 702.157a: "As an additional cost to cast this spell, you may pay [cost] any number of times" and "When this creature enters, if its squad cost
 * was paid, create a token that's a copy of it for each time its squad cost was paid"). The line is the cost and nothing else; the question while casting and the enters trigger are
 * the engine's. A plain mana cost without {X}, or after an em dash costs the grammar reads ("Squad—{1}, Discard a card.", "Squad—Exile four cards from your graveyard."), of which the
 * lowering takes mana, a discard and an exile from the graveyard. Not read: a second squad on one line, other words on the line.
 */
export const KEYWORD_SQUAD = defineRule<readonly IrKeyword[]>({
  id: 'keyword.squad',
  family: 'keyword',
  leading: ['squad', 'squad—'],
  cites: ['CR 702.157a (Squad)', 'CR 601.2b (Casting Spells)', 'CR 118.8 (Costs)'],
  examples: [
    'Squad {1}{W}',
    'Squad {3}',
    'squad {2}',
    'Squad {1}{W}{W}',
    'Squad—{1}, Discard a card.',
    'Squad—Exile four cards from your graveyard.',
    'Squad—Pay 2 life.',
  ],
  rejects: [
    'Squad',
    'Squad {X}',
    'Squad—',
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
      (ctx, pos) => {
        const plain = PLAIN_COST(ctx, pos);
        return plain.ok ? plain : DASH_COSTS(ctx, pos);
      },
      (cost) => ({ kind: 'keyword', name: 'squad', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const SQUAD_KEYWORD_RULES = [KEYWORD_SQUAD];
