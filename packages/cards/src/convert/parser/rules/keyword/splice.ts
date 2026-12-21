/**
 * Keyword rule of Splice onto Arcane (Desperate Ritual, CR 702.47a).
 */
import { literal, map, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/**
 * `keyword.splice`: "Splice onto Arcane {1}{R}" (CR 702.47a: "You may reveal this card from your hand as you cast an Arcane spell. If you do, that spell gains the text of this card's
 * rules text and you pay [cost] as an additional cost to cast that spell."). The line is the quality "Arcane" and a mana cost without {X} and nothing else; the question while casting, the
 * cost and the added text are the engine's, and it runs the card only when the rest of its own text is a plain spell effect (`validateCard`). Not read: another quality, a cost that is no
 * mana, the keyword without a cost, other words on the line.
 */
export const KEYWORD_SPLICE = defineRule<readonly IrKeyword[]>({
  id: 'keyword.splice',
  family: 'keyword',
  leading: ['splice'],
  cites: ['CR 702.47a (Splice)', 'CR 601.2b (Casting Spells)', 'CR 601.2f (Casting Spells)'],
  examples: [
    'Splice onto Arcane {1}{R}',
    'Splice onto Arcane {2}{U}',
    'splice onto arcane {1}{B}',
    'Splice onto Arcane {W}',
  ],
  rejects: [
    'Splice onto Arcane',
    'Splice onto Arcane {X}{R}',
    'Splice onto Arcane—Pay 2 life.',
    'Splice onto Instant or Sorcery {1}{U}',
    'Splice onto creature {1}{G}',
    'Splice onto Arcane {1}{R}.',
    'Splice onto Arcane {1}{R}, haste',
    'Splice onto Arcane {1} {R}',
    'Splice {1}{R}',
    'Flying, splice onto Arcane {1}{R}',
    'Replicate {1}{R}',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.splice',
      map(sequence(literal('splice onto arcane '), MANA_COST), ([, cost]): readonly IrCost[] => [
        cost,
      ]),
      (cost) => ({ kind: 'keyword', name: 'splice', params: [], cost, quality: 'Arcane' }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const SPLICE_KEYWORD_RULES = [KEYWORD_SPLICE];
