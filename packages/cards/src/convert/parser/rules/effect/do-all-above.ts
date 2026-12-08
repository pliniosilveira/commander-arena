/**
 * Effect rule of Multiple Choice: "If X is 4 or more, do all of the above." (CR 608.2c, 107.3a). The instructions of the spell lines before it are done, in order, when its own test holds;
 * the lowering marks the line (`lower/do-all-above.ts`) and `parseFaceText` writes the instructions in.
 */
import { pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.do-all-of-the-above';

/**
 * `effect.do-all-of-the-above`: "do all of the above" (CR 608.2c: the instructions of the lines above, as the sentence after a test says). Not read: "do the above", "do one of the
 * above", "do both", "do all of the above twice", more words after it.
 */
export const EFFECT_DO_ALL_OF_THE_ABOVE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['do'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['do all of the above', 'Do all of the above'],
  rejects: [
    'do the above',
    'do one of the above',
    'do both of the above',
    'do all of the above twice',
    'do all of the above and draw a card',
    'do all of them',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/do all of the above(?![\p{L}\p{N}]| twice| and )/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'doAllAbove', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const DO_ALL_ABOVE_EFFECT_RULES = [EFFECT_DO_ALL_OF_THE_ABOVE].map(quietly);
