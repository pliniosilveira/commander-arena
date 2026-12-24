/**
 * `keyword.offering`: "Artifact offering" (CR 702.48a: "[Quality] offering" means "As an additional cost to cast this spell, you may sacrifice a [quality] permanent. If you chose to
 * pay the additional cost, this spell's total cost is reduced by the sacrificed permanent's mana cost, and you may cast this spell any time you could cast an instant"; Blast-Furnace
 * Hellkite). The engine's keyword `offering` with the filter of the quality, asked as the spell is cast (CR 702.48b). The quality is a card type or a creature type (Patron of the
 * Nezumi: "Rat offering"); another quality is not read. The reminder text in parentheses is dropped before the line is read.
 */
import { fail, pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule } from '../registry';

const CARD_TYPES = ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'];
/** The quality as the engine reads it: a card type in lower case (any case in the text), or a creature type as printed (capitalized); null for any other word. */
function qualityOf(word: string): string | null {
  const lower = word.toLowerCase();
  if (CARD_TYPES.includes(lower)) return lower;
  return CREATURE_TYPES.has(word) ? word : null;
}

export const KEYWORD_OFFERING = defineRule<readonly IrKeyword[]>({
  id: 'keyword.offering',
  family: 'keyword',
  leading: [...CARD_TYPES, ...[...CREATURE_TYPES].map((t) => t.toLowerCase())],
  cites: ['CR 702.48a (Offering)', 'CR 702.48b (Offering)', 'CR 702.48c (Offering)'],
  examples: [
    'Artifact offering',
    'artifact offering',
    'Creature offering',
    'Land offering',
    'Rat offering',
    'Goblin offering',
  ],
  rejects: [
    'Offering',
    'Artifact offering {2}',
    'Artifact offerings',
    'Artifact offering.',
    'goblin offering',
    'Banana offering',
    'Nonartifact offering',
    'Artifact',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/(\p{L}+) offering(?![\p{L}\p{N}])/u)(ctx, pos);
    if (!r.ok) return r;
    const quality = qualityOf(r.value[1] ?? '');
    if (quality === null) return fail(ctx, pos);
    const keyword: IrKeyword = {
      kind: 'keyword',
      name: 'offering',
      params: [],
      quality,
      span: { start: pos, end: r.pos },
      rule: 'keyword.offering',
    };
    return { ok: true, value: [keyword], pos: r.pos };
  },
});

export const OFFERING_RULES = [KEYWORD_OFFERING];
