/**
 * `keyword.offering`: "Artifact offering" (CR 702.48a: "[Quality] offering" means "As an additional cost to cast this spell, you may sacrifice a [quality] permanent. If you chose to
 * pay the additional cost, this spell's total cost is reduced by the sacrificed permanent's mana cost, and you may cast this spell any time you could cast an instant"; Blast-Furnace
 * Hellkite). The engine's keyword `offering` with the filter of the quality, asked as the spell is cast (CR 702.48b). The quality is a card type; a creature type or another quality
 * is not read. The reminder text in parentheses is dropped before the line is read.
 */
import { map, pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { defineRule, node } from '../registry';

const CARD_TYPES = 'artifact|creature|enchantment|land|planeswalker|battle';

export const KEYWORD_OFFERING = defineRule<readonly IrKeyword[]>({
  id: 'keyword.offering',
  family: 'keyword',
  leading: ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'],
  cites: ['CR 702.48a (Offering)', 'CR 702.48b (Offering)', 'CR 702.48c (Offering)'],
  examples: ['Artifact offering', 'artifact offering', 'Creature offering', 'Land offering'],
  rejects: [
    'Offering',
    'Artifact offering {2}',
    'Artifact offerings',
    'Artifact offering.',
    'Goblin offering',
    'Nonartifact offering',
    'Artifact',
  ],
  parse: map(
    node<RegExpExecArray, IrKeyword>(
      'keyword.offering',
      pattern(new RegExp(`(${CARD_TYPES}) offering(?![\\p{L}\\p{N}])`, 'iu')),
      (m) => ({
        kind: 'keyword',
        name: 'offering',
        params: [],
        quality: (m[1] ?? '').toLowerCase(),
      }),
    ),
    (keyword): readonly IrKeyword[] => [keyword],
  ),
});

export const OFFERING_RULES = [KEYWORD_OFFERING];
