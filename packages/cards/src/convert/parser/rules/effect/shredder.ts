/**
 * Effect rules of Shredder, Shadow Master (TMNT Commander deck, copies and token copies).
 *
 * - `effect.copies-of-self-attacking-each-other-opponent`: "for each other opponent, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary".
 * - `effect.sacrifice-those-tokens-at-end-of-combat`: "sacrifice those tokens at end of combat".
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

const COPIES_ID = 'effect.copies-of-self-attacking-each-other-opponent';

/**
 * `effect.copies-of-self-attacking-each-other-opponent`: "for each other opponent, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary" (Shredder,
 * Shadow Master; CR 508.4, 506.3, 111.2, 707.2, 707.9b, 205.4a: one token for each opponent other than the player the creature attacks, each with the copiable values of the creature except
 * that it lacks the supertype legendary, tapped and attacking its opponent without having been declared as an attacker). The engine's `createCopies` of this permanent with `tapped`,
 * `removeSupertypes` and `attackingOtherOpponents`. Only where the source is the attacker (the lowering checks). Not read: "each opponent" (the defending player too), another thing copied,
 * "attacking that player or a planeswalker they control", another exception, no exception, more words after it.
 */
export const EFFECT_COPIES_OF_SELF_ATTACKING_EACH_OTHER_OPPONENT = defineRule<Clauses>({
  id: COPIES_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 508.4 (Declare Attackers Step)',
    'CR 506.3 (Combat Phase)',
    'CR 111.2 (Tokens)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.4a (Supertypes)',
  ],
  examples: [
    "for each other opponent, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary",
    'for each other opponent, create a token that’s a copy of ~ tapped and attacking that player, except it isn’t legendary',
  ],
  rejects: [
    "for each opponent, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary",
    "for each other opponent, create a token that's a copy of ~ tapped and attacking that player",
    "for each other opponent, create a token that's a copy of ~ tapped and attacking that player or a planeswalker they control, except it isn't legendary",
    "for each other opponent, create a token that's a copy of ~ attacking that player, except it isn't legendary",
    "for each other opponent, create a token that's a copy of target creature tapped and attacking that player, except it isn't legendary",
    "for each other opponent, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary and it has haste",
    "for each other opponent, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary and draw a card",
    "for each other player, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal(
        "for each other opponent, create a token that's a copy of ~ tapped and attacking that player",
      ),
      spanned(pattern(new RegExp(`, except it isn['’]t legendary${BOUNDARY}`, 'iu'))),
    )(ctx, pos);
    if (!r.ok) return r;
    // Only the end of the instruction: the sentence goes on with nothing else.
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const clause = makeClause(
      COPIES_ID,
      'createSelfCopiesAttackingOthers',
      {
        removeLegendary: flag(COPIES_ID, true, span),
      },
      span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

const SACRIFICE_ID = 'effect.sacrifice-those-tokens-at-end-of-combat';

/**
 * `effect.sacrifice-those-tokens-at-end-of-combat`: "Sacrifice those tokens at end of combat." (Shredder, Shadow Master; CR 603.7, 603.7c, 511.1, 701.21a): one delayed triggered ability,
 * about the tokens the instruction before made and no other object, that sacrifices them as the end of combat step begins; one that has left by then is a new object and nothing happens to it.
 * The same engine `delayedTrigger` of a `sacrifice` of `moved` that "Sacrifice that token at end of combat." is (read only after an instruction that made tokens, which the lowering checks).
 * Not read: "it", "that token" (`effect.sacrifice-made-token-at-end-of-combat`), another time, another verb, "them".
 */
export const EFFECT_SACRIFICE_THOSE_TOKENS_AT_END_OF_COMBAT = defineRule<Clauses>({
  id: SACRIFICE_ID,
  family: 'effect',
  leading: ['sacrifice'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 511.1 (End of Combat Step)',
    'CR 701.21a (Sacrifice)',
  ],
  examples: ['sacrifice those tokens at end of combat', 'Sacrifice those tokens at end of combat'],
  rejects: [
    'sacrifice those tokens at the end of combat',
    'sacrifice them at end of combat',
    'sacrifice that token at end of combat',
    'sacrifice those creatures at end of combat',
    'sacrifice those tokens at end of combat and draw a card',
    'sacrifice those tokens at the beginning of the next end step',
    'exile those tokens at end of combat',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`sacrifice those tokens at end of combat${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(SACRIFICE_ID, 'sacrificeAtEndOfCombatMade', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const SHREDDER_EFFECT_RULES = [
  EFFECT_COPIES_OF_SELF_ATTACKING_EACH_OTHER_OPPONENT,
  EFFECT_SACRIFICE_THOSE_TOKENS_AT_END_OF_COMBAT,
];
