/**
 * Effect rule of Mirror Match: "For each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking that creature."
 * (CR 506.3e, 509.1h, 509.3a-d, 707.2, 111.2).
 */
import { fail, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copies-blocking-attackers';

/**
 * `effect.copies-blocking-attackers`: "for each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking that creature"
 * (Mirror Match; CR 506.3e, 509.1h, 509.3a-d, 707.2, 111.2): one token for each creature that is attacking the controller of the effect as a player or a planeswalker that player controls
 * (a battle is not named; with more opponents the attackers of the other players are left out), with the copiable values of that creature, entering the battlefield blocking it (never
 * declared as a blocker). The engine's `createCopies` of the group with `blockingOriginals`; "those tokens" after it are every token made. Also read with "attacking you" alone. Not read:
 * another group, another thing blocked, an exception to the copy, a count, more words after it.
 */
export const EFFECT_COPIES_BLOCKING_ATTACKERS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 506.3e (Combat Phase)',
    'CR 509.1h (Declare Blockers Step)',
    'CR 509.3a (Declare Blockers Step)',
    'CR 707.2 (Copying Objects)',
    'CR 111.2 (Tokens)',
  ],
  examples: [
    "for each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking that creature",
    'For each creature attacking you or a planeswalker you control, create a token that’s a copy of that creature and that’s blocking that creature',
    "for each creature attacking you, create a token that's a copy of that creature and that's blocking that creature",
  ],
  rejects: [
    "for each creature attacking you or a planeswalker you control, create a token that's a copy of that creature",
    "for each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking target creature",
    "for each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking that creature and draw a card",
    "for each creature attacking you or a planeswalker, create a token that's a copy of that creature and that's blocking that creature",
    "for each creature attacking an opponent, create a token that's a copy of that creature and that's blocking that creature",
    'for each creature attacking you or a planeswalker you control, create two tokens that are copies of that creature and that are blocking that creature',
    "for each creature you control, create a token that's a copy of that creature and that's blocking that creature",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /for each creature attacking you( or a planeswalker you control)?, create a token that['’]s a copy of that creature and that['’]s blocking that creature(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const { value: words, span } = r.value;
    const group = words[0].slice(0, words[0].indexOf(','));
    const objects: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        attackingYou: words[1] === undefined ? true : 'orPlaneswalkers',
        raw: group,
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: span.start, end: span.start + group.length },
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'createCopiesBlockingEach', { objects }, span)],
      pos: r.pos,
    };
  },
});

const ATTACKING_ID = 'effect.copies-attacking-each';

/**
 * `effect.copies-attacking-each`: "for each attacking modified creature you control, create a tapped and attacking token that's a copy of that creature" (Mirror-Style Master; CR 508.4, 700.9, 707.2). Not read: another group, a group that is not attacking, another end of the tokens.
 */
export const EFFECT_COPIES_ATTACKING_EACH = defineRule<Clauses>({
  id: ATTACKING_ID,
  family: 'effect',
  leading: ['for'],
  cites: ['CR 508.4 (Declare Attackers Step)', 'CR 700.9 (General)', 'CR 707.2 (Copying Objects)'],
  examples: [
    "for each attacking modified creature you control, create a tapped and attacking token that's a copy of that creature",
    "for each attacking creature you control, create a tapped and attacking token that's a copy of that creature",
  ],
  rejects: [
    "for each modified creature you control, create a tapped and attacking token that's a copy of that creature",
    "for each attacking creature you control, create a token that's a copy of that creature",
    "for each attacking creature an opponent controls, create a tapped and attacking token that's a copy of that creature",
    "for each attacking creature you control, create two tapped and attacking tokens that are copies of that creature",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /for each attacking (modified )?creature you control, create a tapped and attacking token that['’]s a copy of that creature(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const { value: words, span } = r.value;
    const group = words[0].slice(0, words[0].indexOf(','));
    const objects: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        controller: 'you',
        attacking: true,
        ...(words[1] === undefined ? {} : { modified: true }),
        raw: group,
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: span.start, end: span.start + group.length },
      rule: ATTACKING_ID,
    };
    return {
      ok: true,
      value: [makeClause(ATTACKING_ID, 'createCopiesAttackingEach', { objects }, span)],
      pos: r.pos,
    };
  },
});

export const COPIES_BLOCKING_ATTACKERS_EFFECT_RULES = [
  EFFECT_COPIES_BLOCKING_ATTACKERS,
  EFFECT_COPIES_ATTACKING_EACH,
];
