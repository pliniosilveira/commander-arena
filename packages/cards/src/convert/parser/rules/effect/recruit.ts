/**
 * Effect rule of the keyword action recruit: "you recruit" (The Queen of Dale). The reminder text is the definition: "Draw a card, then discard a card. If you discarded a nonland card, create a
 * 1/1 white Human Soldier creature token." The engine runs it as its `draw`, `discard` and a `conditional` on `thisWayAtLeast` of `discardedNonland` with a `createToken`; only the word is new.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RECRUIT_ID = 'effect.you-recruit';

/**
 * `effect.you-recruit`: "you recruit", or the bare word as an instruction ("I — Recruit.", The Mountain-king's Return, CR 701.70a) (the reminder text of the keyword action: draw a card, then discard a card; if a nonland card was discarded, create a 1/1 white Human Soldier creature
 * token). Not read: another player ("each opponent recruits", "target player recruits"), a count ("you recruit twice"), "you may recruit", more after the verb.
 */
export const EFFECT_YOU_RECRUIT = defineRule<Clauses>({
  id: RECRUIT_ID,
  family: 'effect',
  leading: ['you', 'recruit'],
  cites: [
    'CR 701.70a (Recruit)',
    'CR 701.9 (Discard)',
    'CR 121.1 (Drawing a Card)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 111.1 (Tokens)',
  ],
  examples: ['you recruit', 'You recruit', 'Recruit', 'recruit'],
  rejects: [
    'you recruit twice',
    'you recruited',
    'each opponent recruits',
    'target player recruits',
    'you may recruit',
    'you recruit a creature',
    'recruit twice',
    'recruits',
    'recruit a creature',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`(?:you )?recruit${BOUNDARY}(?! (?:twice|a|an|\\d|X)\\b)`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return { ok: true, value: [makeClause(RECRUIT_ID, 'recruit', {}, r.value.span)], pos: r.pos };
  },
});

export const RECRUIT_EFFECT_RULES = [EFFECT_YOU_RECRUIT];
