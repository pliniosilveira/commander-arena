/**
 * Keyword rules of Ninjutsu (CR 702.49a): "Ninjutsu {1}{R}", and of its variant Commander ninjutsu (CR 702.49d): "Commander ninjutsu {U}{B}".
 */
import { literal, map, sequence } from '../../combinators';
import type { IrCost, IrKeyword } from '../../ir/types';
import { defineRule, family, node } from '../registry';

const MANA_COST = family<IrCost>('cost', { only: ['cost.mana'] });

/**
 * `keyword.ninjutsu`: "Ninjutsu {1}{R}" (an activated ability that works from the hand: pay the cost and return an unblocked attacker you control to its owner's hand, and the card enters
 * the battlefield tapped and attacking the same defender). The line is the cost and nothing else; the return of the attacker, the timing and the attack target are the engine's. A plain
 * mana cost without {X}. Not read: another kind of cost (the "Commander ninjutsu" form is `keyword.commander-ninjutsu`), a second ninjutsu on one line, other words on the line.
 */
export const KEYWORD_NINJUTSU = defineRule<readonly IrKeyword[]>({
  id: 'keyword.ninjutsu',
  family: 'keyword',
  leading: ['ninjutsu'],
  cites: ['CR 702.49a (Ninjutsu)', 'CR 509.1h (Unblocked)'],
  examples: ['Ninjutsu {1}{R}', 'Ninjutsu {U}', 'Ninjutsu {2}{B}{B}', 'ninjutsu {1}{G}'],
  rejects: [
    'Ninjutsu',
    'Ninjutsu {X}',
    'Ninjutsu {R/G}',
    'Ninjutsu—Pay 2 life.',
    'Ninjutsu {1}{R}.',
    'Ninjutsu {1}{R}, haste',
    'Ninjutsu {1}{R} {1}',
    'Ninjutsu {1}{R}, ninjutsu {2}',
    'Ninjutsus {1}{R}',
    'Flying, ninjutsu {1}{R}',
    'Commander ninjutsu {1}{R}',
    'Plot {1}{R}',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.ninjutsu',
      map(sequence(literal('ninjutsu '), MANA_COST), ([, cost]): readonly IrCost[] => [cost]),
      (cost) => ({ kind: 'keyword', name: 'ninjutsu', params: [], cost }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

/**
 * `keyword.commander-ninjutsu`: "Commander ninjutsu {U}{B}" (CR 702.49d: the variant of ninjutsu that also functions while the card is in the command zone). The same keyword as
 * `keyword.ninjutsu`, marked `commanderNinjutsu`, which the lowering turns into the engine's `commander` flag. A plain mana cost without {X}; nothing else on the line.
 */
export const KEYWORD_COMMANDER_NINJUTSU = defineRule<readonly IrKeyword[]>({
  id: 'keyword.commander-ninjutsu',
  family: 'keyword',
  leading: ['commander'],
  cites: ['CR 702.49d (Ninjutsu)', 'CR 702.49a (Ninjutsu)', 'CR 509.1h (Unblocked)'],
  examples: ['Commander ninjutsu {U}{B}', 'Commander ninjutsu {2}{B}'],
  rejects: [
    'Commander ninjutsu',
    'Commander ninjutsu {X}',
    'Commander ninjutsu {U}{B}.',
    'Commander ninjutsu {U}{B}, flying',
    'Commander ninjutsu—Pay 2 life.',
    'Ninjutsu {U}{B}',
    'Commander ninjutsus {U}{B}',
  ],
  parse: map(
    node<readonly IrCost[], IrKeyword>(
      'keyword.commander-ninjutsu',
      map(sequence(literal('commander ninjutsu '), MANA_COST), ([, cost]): readonly IrCost[] => [
        cost,
      ]),
      (cost) => ({
        kind: 'keyword',
        name: 'ninjutsu',
        params: [],
        cost,
        commanderNinjutsu: true,
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const NINJUTSU_KEYWORD_RULES = [KEYWORD_NINJUTSU, KEYWORD_COMMANDER_NINJUTSU];
