/**
 * "Champion an [object]" (CR 702.72a; Wren's Run Packmaster: "Champion an Elf"): a keyword line that stands for two linked abilities the engine builds from the keyword
 * (CR 702.72b, 607.2k). The object is "a creature" or one or two creature types. The reminder text in parentheses is not part of the line the grammar reads.
 */
import { CREATURE_TYPES } from '@commander-arena/engine';
import { fail, pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { defineRule, spanned } from '../registry';

const KINDS: ReadonlySet<string> = new Set(CREATURE_TYPES);

/**
 * `keyword.champion`: "Champion a creature", "Champion an Elf", "Champion a Goblin or Shaman". Not read: "Champion" alone, a word that is no creature type, a card type other
 * than "creature", a second keyword or anything else on the line.
 */
export const KEYWORD_CHAMPION = defineRule<readonly IrKeyword[]>({
  id: 'keyword.champion',
  family: 'keyword',
  leading: ['champion'],
  cites: ['CR 702.72a (Champion)', 'CR 702.72b (Champion)'],
  examples: [
    'Champion a creature',
    'Champion an Elf',
    'champion an Elemental',
    'Champion a Goblin or Shaman',
  ],
  rejects: [
    'Champion',
    'Champion an Elf.',
    'Champion an elf',
    'Champion a land',
    'Champion a Banana',
    'Champion an Elf, flying',
    'Champion a creature or Elf',
    'Champion an Elf card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/[Cc]hampion an? (creature|[A-Z][a-z]+(?: or [A-Z][a-z]+)?)(?![\p{L}\p{N}]|[ ,.])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const names = (r.value.value[1] ?? '').split(' or ');
    if (names[0] !== 'creature' && !names.every((n) => KINDS.has(n))) return fail(ctx, pos);
    const span = r.value.span;
    const keyword: IrKeyword = {
      kind: 'keyword',
      name: 'champion',
      params: names.map((name) => ({ kind: 'name', name, span, rule: 'keyword.champion' })),
      span,
      rule: 'keyword.champion',
    };
    return { ok: true, value: [keyword], pos: r.pos };
  },
});

export const CHAMPION_KEYWORD_RULES = [KEYWORD_CHAMPION];
