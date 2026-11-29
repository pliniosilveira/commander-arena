/**
 * The keyword line Level up (CR 702.87, 711): "Level up {1}{G}". The reminder text in parentheses is dropped before the line is read. The engine expands the keyword into the
 * activated ability "[Cost]: Put a level counter on this permanent. Activate only as a sorcery." (`rules/derive-keywords.ts`), so the lowering only builds the keyword node with its
 * cost, a plain mana cost (the only one printed on a leveler card). The line stands alone; the level symbols below it are read by the face parser (`parse-face.ts`).
 */
import type { IrKeyword } from '../../ir/types';
import { defineRule } from '../registry';
import { upkeepKeyword } from './upkeep';

/** `keyword.level-up`: "Level up {1}{G}" (CR 702.87a). */
export const KEYWORD_LEVEL_UP = defineRule<readonly IrKeyword[]>({
  id: 'keyword.level-up',
  family: 'keyword',
  leading: ['level'],
  cites: ['CR 702.87a (Level Up)', 'CR 702.87b (Level Up)'],
  examples: ['Level up {1}{G}', 'Level up {3}', 'Level up {R}', 'level up {2}{U}'],
  rejects: [
    'Level up',
    'Level up {X}',
    'Level up {W/U}',
    'Level up—Pay 2 life.',
    'Level up {1}{G}.',
    'Level up {1}{G}, flying',
    'Level up {1}{G} {1}',
    'Level ups {1}{G}',
    'Flying, level up {1}{G}',
    'Level 2 {1}{G}',
  ],
  parse: upkeepKeyword('keyword.level-up', 'level up', 'levelUp'),
});

export const LEVEL_UP_KEYWORD_RULES = [KEYWORD_LEVEL_UP];
