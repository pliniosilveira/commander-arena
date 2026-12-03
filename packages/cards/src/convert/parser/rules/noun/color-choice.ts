/**
 * Noun rules of the Eldrazi Incursion deck (issue 115), group E2: "each permanent unless it's colorless or it's only the color its controller chose" (Selective Obliteration, CR 105.2,
 * 101.4, 608.2d).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'noun.each-permanent-unless-colorless-or-chosen-color';

/**
 * `noun.each-permanent-unless-colorless-or-chosen-color`: "each permanent unless it's colorless or it's only the color its controller chose" (CR 105.2a, 105.2c, 101.4, 608.2d): every
 * permanent that has a color and is not exactly the one color its controller chose in a "each player chooses a color" instruction before it in the same text (a multicolored
 * permanent always). The engine's `notColorlessNorOnlyChosenColor`, read where an effect's `each` selector is read, and valid only after an `eachPlayerChooses` of the same sequence
 * (`validateCard`). Not read: a kind of permanent ("each creature"), "other", "you chose", only one of the two exceptions.
 */
export const NOUN_EACH_PERMANENT_UNLESS_COLORLESS_OR_CHOSEN_COLOR = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 105.2 (Colors)',
    'CR 101.4 (The Magic Golden Rules)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "each permanent unless it's colorless or it's only the color its controller chose",
    'each permanent unless it’s colorless or it’s only the color its controller chose',
  ],
  rejects: [
    "each permanent unless it's colorless",
    "each permanent unless it's only the color its controller chose",
    "each creature unless it's colorless or it's only the color its controller chose",
    "each permanent unless it's colorless or it's only the color you chose",
    "each other permanent unless it's colorless or it's only the color its controller chose",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each permanent unless it['’]s colorless or it['’]s only the color its controller chose(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        zone: 'battlefield',
        notColorlessNorOnlyChosenColor: true,
        raw: ctx.text.slice(pos, r.pos),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const COLOR_CHOICE_NOUN_RULES = [NOUN_EACH_PERMANENT_UNLESS_COLORLESS_OR_CHOSEN_COLOR];
