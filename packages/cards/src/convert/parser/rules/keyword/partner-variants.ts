/**
 * "Partner—Friends forever" and "Doctor's companion" (CR 702.124i, 702.124m): partner variants, deck-construction abilities with no effect in a game. `packages/cards` pairs the
 * commanders that have them (`validate/partner.ts`). The reminder text in parentheses is not part of the line the grammar reads.
 */
import { pattern } from '../../combinators';
import type { IrKeyword } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `keyword.partner-friends-forever`: "Partner—Friends forever" or "Friends forever", alone on the line. Not read: plain "Partner", another text after the dash, a second keyword
 * on the line, a period.
 */
export const KEYWORD_PARTNER_FRIENDS_FOREVER = defineRule<readonly IrKeyword[]>({
  id: 'keyword.partner-friends-forever',
  family: 'keyword',
  leading: ['partner—', 'friends'],
  cites: ['CR 702.124i (Partner)'],
  examples: ['Partner—Friends forever', 'Friends forever', 'partner—friends forever'],
  rejects: [
    'Partner',
    'Partner—',
    'Partner—Friends',
    'Partner—Character select',
    'Partner—Friends forever.',
    'Partner—Friends forever, flying',
    'Friends forever 2',
    'Friends forevermore',
    'Partner with Friends forever',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/(?:[Pp]artner—)?[Ff]riends forever(?![\p{L}\p{N}'’,.-])/u))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const keyword: IrKeyword = {
      kind: 'keyword',
      name: 'partnerFriendsForever',
      params: [],
      span: r.value.span,
      rule: 'keyword.partner-friends-forever',
    };
    return { ok: true, value: [keyword], pos: r.pos };
  },
});

/** `keyword.doctors-companion`: "Doctor's companion", alone on the line. Not read: a period, a plural, a second keyword on the line. */
export const KEYWORD_DOCTORS_COMPANION = defineRule<readonly IrKeyword[]>({
  id: 'keyword.doctors-companion',
  family: 'keyword',
  leading: ['doctor’s', "doctor's"],
  cites: ['CR 702.124m (Partner)'],
  examples: ['Doctor’s companion', "Doctor's companion", 'doctor’s companion'],
  rejects: [
    'Doctor',
    'Doctor’s',
    'Doctor’s companion.',
    'Doctor’s companions',
    'Doctors companion',
    'Doctor’s companion, flying',
    'Partner—Doctor’s companion',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/[Dd]octor['’]s companion(?![\p{L}\p{N}'’,.-])/u))(ctx, pos);
    if (!r.ok) return r;
    const keyword: IrKeyword = {
      kind: 'keyword',
      name: 'doctorsCompanion',
      params: [],
      span: r.value.span,
      rule: 'keyword.doctors-companion',
    };
    return { ok: true, value: [keyword], pos: r.pos };
  },
});

export const PARTNER_VARIANT_KEYWORD_RULES = [
  KEYWORD_PARTNER_FRIENDS_FOREVER,
  KEYWORD_DOCTORS_COMPANION,
];
