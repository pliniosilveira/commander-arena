/**
 * "Partner—Character select" (CR 702.124i, Teenage Mutant Ninja Turtles): a partner variant, a deck-construction ability with no effect in a game. `packages/cards` pairs two
 * commanders that both print it (`validate/partner.ts`, the same text on both). The reminder text in parentheses is not part of the line the grammar reads.
 */
import { pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `keyword.partner-character-select`: "Partner—Character select", alone on the line. Not read: plain "Partner", "Partner—Friends forever", another text after the dash, a second
 * keyword on the line, a period.
 */
export const KEYWORD_PARTNER_CHARACTER_SELECT = defineRule<readonly IrKeyword[]>({
  id: 'keyword.partner-character-select',
  family: 'keyword',
  leading: ['partner—'],
  cites: ['CR 702.124i (Partner)'],
  examples: ['Partner—Character select', 'partner—character select'],
  rejects: [
    'Partner',
    'Partner—',
    'Partner—Character',
    'Partner—Friends forever',
    'Partner—Character select.',
    'Partner—Character select, flying',
    'Partner—Character selection',
    'Partner with Character select',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/[Pp]artner—[Cc]haracter select(?![\p{L}\p{N}'’,.-])/u))(ctx, pos);
    if (!r.ok) return r;
    const keyword: IrKeyword = {
      kind: 'keyword',
      name: 'partnerCharacterSelect',
      params: [],
      span: r.value.span,
      rule: 'keyword.partner-character-select',
    };
    return { ok: true, value: [keyword], pos: r.pos };
  },
});

export const PARTNER_CHARACTER_SELECT_KEYWORD_RULES = [KEYWORD_PARTNER_CHARACTER_SELECT];
