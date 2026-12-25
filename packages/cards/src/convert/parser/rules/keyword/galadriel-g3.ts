/**
 * Keyword rules of group 3 of the Galadriel deck (issue 43): Buyback (Mystic Speculation, CR 702.27a).
 */
import { choice, literal, map, optional, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });
const SACRIFICE_COST = family<IrCost>('cost', { only: ['cost.sacrifice'] });

/**
 * `keyword.buyback`: "Buyback {2}" (CR 702.27a: "You may pay an additional [cost] as you cast this spell" and "If the buyback cost was paid, put this spell into its owner's hand instead of
 * into that player's graveyard as it resolves"). The line is the cost and nothing else; the question while casting and the card's return to the hand are the engine's. A plain mana cost
 * without {X}, or "Buyback—Sacrifice a land." (Constant Mists: a sacrifice after an em dash, ending like a sentence). Not read: another kind of cost, a second buyback, other words on the line.
 */
export const KEYWORD_BUYBACK = defineRule<readonly IrKeyword[]>({
  id: 'keyword.buyback',
  family: 'keyword',
  leading: ['buyback', 'buyback—sacrifice'],
  cites: ['CR 702.27a (Buyback)', 'CR 601.2b (Casting Spells)', 'CR 118.8 (Costs)'],
  examples: [
    'Buyback {2}',
    'Buyback {3}',
    'Buyback {1}{U}',
    'buyback {4}',
    'Buyback—Sacrifice a land.',
  ],
  rejects: [
    'Buyback',
    'Buyback {X}',
    'Buyback {R/G}',
    'Buyback—Pay 2 life.',
    'Buyback—Sacrifice',
    'Buyback {2}.',
    'Buyback {2}, haste',
    'Buyback {2} {1}',
    'Buyback {2}, buyback {1}',
    'Buybacks {2}',
    'Flying, buyback {2}',
    'Replicate {2}',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.buyback',
      choice(
        map(sequence(literal('buyback '), MANA_COST), ([, cost]): readonly IrCost[] => [cost]),
        map(
          sequence(literal('buyback—'), SACRIFICE_COST, optional(literal('.'), null)),
          ([, cost]): readonly IrCost[] => [cost],
        ),
      ),
      (cost) => ({ kind: 'keyword', name: 'buyback', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.recover`: "Recover {2}{B}" (Grim Harvest; CR 702.59a: "When a creature is put into your graveyard from the battlefield, you may pay [cost]. If you do, return this card from your
 * graveyard to your hand. Otherwise, exile this card."). The line is the cost and nothing else: a plain mana cost without {X}. Not read: a cost of another kind after an em dash.
 */
export const KEYWORD_RECOVER = defineRule<readonly IrKeyword[]>({
  id: 'keyword.recover',
  family: 'keyword',
  leading: ['recover'],
  cites: ['CR 702.59a (Recover)', 'CR 118.8 (Costs)'],
  examples: ['Recover {2}{B}', 'Recover {1}{U}', 'recover {3}'],
  rejects: [
    'Recover',
    'Recover {X}',
    'Recover—Pay half your life, rounded up.',
    'Recover {2}{B}.',
    'Recover {2}{B}, haste',
    'Recover {2} {1}',
    'Recovers {2}',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.recover',
      map(sequence(literal('recover '), MANA_COST), ([, cost]): readonly IrCost[] => [cost]),
      (cost) => ({ kind: 'keyword', name: 'recover', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const GALADRIEL_G3_KEYWORD_RULES = [KEYWORD_BUYBACK, KEYWORD_RECOVER];
