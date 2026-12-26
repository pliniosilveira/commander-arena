/**
 * `keyword.vanishing-unnumbered`: "Vanishing" with no number (CR 702.63b): the permanent has the upkeep removal and the sacrifice, and enters with no time counters of its own
 * (Out of Time puts them on itself). The numbered form is `keyword.line`.
 */
import { fail, pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { defineRule, spanned } from '../registry';

export const KEYWORD_VANISHING_UNNUMBERED = defineRule<readonly IrKeyword[]>({
  id: 'keyword.vanishing-unnumbered',
  family: 'keyword',
  leading: ['vanishing'],
  cites: ['CR 702.63b (Vanishing)'],
  examples: ['Vanishing'],
  rejects: ['Vanishing 3', 'Vanishing.', 'Vanishing, flying', 'Vanish'],
  parse: (ctx, pos) => {
    const read = spanned(pattern(/vanishing$/iu))(ctx, pos);
    if (!read.ok) return fail(ctx, pos);
    const keyword: IrKeyword = {
      kind: 'keyword',
      name: 'vanishing',
      params: [],
      span: read.value.span,
      rule: 'keyword.vanishing-unnumbered',
    };
    return { ok: true, value: [keyword], pos: read.pos };
  },
});

export const VANISHING_KEYWORD_RULES = [KEYWORD_VANISHING_UNNUMBERED];
