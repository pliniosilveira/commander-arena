/**
 * Effect rules of group 3 of the Ahoy Mateys deck (put onto the battlefield tapped and attacking).
 *
 * - `effect.look-defenders-hand-put-attacking`: "Look at defending player's hand. You may put a creature card from it onto the battlefield under your control tapped and attacking that
 *   player or a planeswalker they control." (Zara, CR 508.4, 402.3, 608.2d).
 * - `effect.exile-created-tokens-at-end-step`: "exile all tokens created with it at the beginning of the next end step." (Arcane Artisan, CR 603.7, 607.2a).
 * - `effect.return-that-creature-at-end-step`: "Return that creature to its owner's hand at the beginning of the next end step." (Zara, CR 603.7, 603.7c, 108.3).
 */
import { fail, pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/** Succeeds, reading nothing, when the text from here on is the end of the sentence (a period or the end of the text). */
const endsSentence = (ctx: { text: string }, pos: number): boolean =>
  /^(?:\.|$)/u.test(ctx.text.slice(pos));

/**
 * `effect.look-defenders-hand-put-attacking`: "Look at defending player's hand. You may put a creature card from it onto the battlefield under your control tapped and attacking that
 * player or a planeswalker they control." (CR 508.4, 402.3, 608.2d, 110.2a: the two sentences are one instruction, kept together by `segment.ts`; the creature enters under the
 * control of the controller of the ability, tapped, and joins the combat attacking the defending player, never declared as an attacker). The engine's `moveToZone` of a `choose`
 * with `fromHandOf` the defending player, then `enterAttacking`. Not read: another player, another card kind, a
 * second "may", another state.
 */
export const EFFECT_LOOK_DEFENDERS_HAND_PUT_ATTACKING = defineRule<Clauses>({
  id: 'effect.look-defenders-hand-put-attacking',
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 508.4 (Declare Attackers Step)',
    'CR 402.3 (Hand)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    "look at defending player's hand. you may put a creature card from it onto the battlefield under your control tapped and attacking that player or a planeswalker they control",
    "Look at defending player's hand. You may put a creature card from it onto the battlefield under your control tapped and attacking that player or a planeswalker they control",
  ],
  rejects: [
    "look at defending player's hand",
    "look at defending player's hand. you may put a creature card from it onto the battlefield under your control tapped and attacking that player",
    "look at defending player's hand. you may put a creature card from it onto the battlefield under your control tapped",
    "look at defending player's hand. you may put a land card from it onto the battlefield under your control tapped and attacking that player or a planeswalker they control",
    "look at target player's hand. you may put a creature card from it onto the battlefield under your control tapped and attacking that player or a planeswalker they control",
    "look at defending player's hand. put a creature card from it onto the battlefield under your control tapped and attacking that player or a planeswalker they control",
    "look at defending player's hand. you may put a creature card from it onto the battlefield tapped and attacking that player or a planeswalker they control",
    "look at defending player's hand. you may put a creature card from it onto the battlefield under your control tapped and attacking that player or a planeswalker they control and draw a card",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.look-defenders-hand-put-attacking';
    const r = spanned(
      pattern(
        new RegExp(
          `look at defending player['’]s hand\\. you may put a creature card from it onto the battlefield under your control tapped and attacking that player or a planeswalker they control${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'lookHandPutAttacking', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.return-that-creature-at-end-step`: "Return that creature to its owner's hand at the beginning of the next end step." (CR 603.7, 603.7c, 400.7j, 108.3: a delayed triggered
 * ability about the creature the instruction before it put onto the battlefield; once that object has changed zones it is a new object and the ability does nothing). The engine's
 * `delayedTrigger` at the end step of each turn, whose effect moves the `moved` objects to their owner's hand. Not read: "your next end step", another object, another zone.
 */
export const EFFECT_RETURN_THAT_CREATURE_AT_END_STEP = defineRule<Clauses>({
  id: 'effect.return-that-creature-at-end-step',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 108.3 (Owners and Controllers)',
  ],
  examples: [
    "return that creature to its owner's hand at the beginning of the next end step",
    "Return that creature to its owner's hand at the beginning of the next end step",
    'return that creature to your hand at the beginning of the next end step',
  ],
  rejects: [
    "return that creature to its owner's hand at the beginning of your next end step",
    "return that creature to its owner's hand at the beginning of the next end step and draw a card",
    "return that creature to its owner's hand",
    "return that creature to its owner's hand at the beginning of the next end",
    "return those creatures to its owner's hand at the beginning of the next end step",
    "return target creature to its owner's hand at the beginning of the next end step",
    'return that creature to the command zone at the beginning of the next end step',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.return-that-creature-at-end-step';
    const r = spanned(
      pattern(
        new RegExp(
          // "your hand" (Ilharg, the Raze-Boar): a card that came from your hand is yours (CR 400.3).
          `return that creature to (?:its owner['’]s|your) hand at the beginning of the next end step${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'returnThatCreatureAtEndStep', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.return-self-at-end-step`: "Return ~ to its owner's hand at the beginning of the next end step." (Sakashima the Impostor, CR 603.7, 603.7c, 108.3: a delayed triggered ability
 * about the permanent itself, which does nothing once it has changed zones, CR 400.7). The engine's `delayedTrigger` at the end step of each turn, whose effect moves the source
 * to its owner's hand. Not read: "your next end step", another object, another zone, more text.
 */
export const EFFECT_RETURN_SELF_AT_END_STEP = defineRule<Clauses>({
  id: 'effect.return-self-at-end-step',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 108.3 (Owners and Controllers)',
  ],
  examples: [
    "return ~ to its owner's hand at the beginning of the next end step",
    "Return ~ to its owner's hand at the beginning of the next end step",
  ],
  rejects: [
    "return ~ to its owner's hand at the beginning of your next end step",
    "return ~ to its owner's hand at the beginning of the next end step and draw a card",
    "return ~ to its owner's hand",
    "return ~ to its owner's hand at the beginning of the next end",
    "return target creature to its owner's hand at the beginning of the next end step",
    'return ~ to the command zone at the beginning of the next end step',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.return-self-at-end-step';
    const r = spanned(
      pattern(
        new RegExp(
          `return ~ to its owner['’]s hand at the beginning of the next end step${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'returnSelfAtEndStep', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-other-created-tokens`: "exile all other tokens created with ~" (Faerie Artisans, CR 607.2a, 608.2c): the tokens the permanent's linked ability made, but not those the
 * instruction before just made. The engine's `exile` of `createdWithThis` with `otherThanMoved`; the lowering wants a token made just before. Not read: a delay, another zone, more text.
 */
export const EFFECT_EXILE_OTHER_CREATED_TOKENS = defineRule<Clauses>({
  id: 'effect.exile-other-created-tokens',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 607.2a (Linked Abilities)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['exile all other tokens created with ~', 'Exile all other tokens created with it'],
  rejects: [
    'exile all tokens created with ~',
    'exile all other tokens',
    'exile all other creature tokens created with ~',
    'exile all other tokens created with that creature',
    'exile all other tokens created with ~ at the beginning of the next end step',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-other-created-tokens';
    const r = spanned(
      pattern(new RegExp(`exile all other tokens created with (?:it|~)${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'exileOtherCreatedTokens', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-created-tokens-at-end-step`: "exile all tokens created with it at the beginning of the next end step." (Arcane Artisan, CR 603.7, 607.2a, 400.7: a delayed triggered
 * ability that exiles the tokens the permanent created with its linked ability, found as it resolves, also those made after the permanent left). The engine's `delayedTrigger` at the
 * end step of each turn, whose effect exiles `createdWithThis`; "it" is the permanent the ability belongs to, which the face links to the effect that makes the tokens. Not read:
 * "your next end step", "all tokens" of any other kind, another object, another zone, more text.
 */
export const EFFECT_EXILE_CREATED_TOKENS_AT_END_STEP = defineRule<Clauses>({
  id: 'effect.exile-created-tokens-at-end-step',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 607.2a (Linked Abilities)',
    'CR 400.7 (General)',
  ],
  examples: [
    'exile all tokens created with it at the beginning of the next end step',
    'Exile all tokens created with ~ at the beginning of the next end step',
  ],
  rejects: [
    'exile all tokens created with it at the beginning of your next end step',
    'exile all tokens created with it at the beginning of the next end step and draw a card',
    'exile all tokens created with it',
    'exile all tokens at the beginning of the next end step',
    'exile all tokens created with that creature at the beginning of the next end step',
    'exile all creature tokens created with it at the beginning of the next end step',
    'exile all cards created with it at the beginning of the next end step',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-created-tokens-at-end-step';
    const r = spanned(
      pattern(
        new RegExp(
          `exile all tokens created with (?:it|~) at the beginning of the next end step${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'exileCreatedTokensAtEndStep', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line these rules do not read stops where it always did. */
export const AHOY_G3_EFFECT_RULES = [
  quietly(EFFECT_LOOK_DEFENDERS_HAND_PUT_ATTACKING),
  quietly(EFFECT_RETURN_THAT_CREATURE_AT_END_STEP),
  quietly(EFFECT_RETURN_SELF_AT_END_STEP),
  quietly(EFFECT_EXILE_CREATED_TOKENS_AT_END_STEP),
  quietly(EFFECT_EXILE_OTHER_CREATED_TOKENS),
];
