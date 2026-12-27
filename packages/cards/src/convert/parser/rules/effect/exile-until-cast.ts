/**
 * Effect rules of Strago and Relm (deck support issue 97): "Target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may
 * cast that card without paying its mana cost. If you cast a creature spell this way, it gains haste and "At the beginning of the end step, sacrifice this creature."".
 */
import { literal, map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause, single } from './operands';

/**
 * `effect.exile-until-cast-free`: "Exile cards from the top of your library until you exile a nonland card. You may cast that card without paying its mana cost." (Sarevok's Tome, CR 701.13,
 * 608.2g, 118.9): the cards before the one found stay exiled. The two sentences are one instruction that `splitSentences` keeps together. The engine's `exileUntilFound` of the controller's
 * library, then the `castFree` of the card found. Not read: another player, another place, "if you don't", a rider.
 */
export const EFFECT_EXILE_UNTIL_CAST_FREE = defineRule<Clauses>({
  id: 'effect.exile-until-cast-free',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: [
    'exile cards from the top of your library until you exile a nonland card. You may cast that card without paying its mana cost',
    'exile cards from the top of your library until you exile an instant or sorcery card. You may cast that card without paying its mana cost',
  ],
  rejects: [
    'exile cards from the top of your library until you exile a nonland card',
    'exile cards from the top of your library until you exile a nonland card. You may cast that card',
    'exile cards from the top of your library until you exile a nonland card. Cast that card without paying its mana cost',
    "exile cards from the top of your library until you exile a nonland card. You may cast that card without paying its mana cost. If you don't, put it into your hand",
    "exile cards from the top of target player's library until you exile a nonland card. You may cast that card without paying its mana cost",
    'exile cards from the top of your library until you exile a nonland card. You may cast it without paying its mana cost',
  ],
  parse: single(
    'effect.exile-until-cast-free',
    sequence(
      pattern(/exile cards from the top of your library until you exile /iu),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      pattern(/\. you may cast that card without paying its mana cost(?![\p{L}\p{N}])/iu),
    ),
    ([, card]) => ({
      verb: 'exileUntilCastFree',
      args: {
        player: {
          kind: 'noun',
          det: 'you',
          filter: { raw: 'you' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: 0, end: 0 },
          rule: 'effect.exile-until-cast-free',
        } satisfies IrNoun,
        card: { ...card, upTo: false, plural: false },
      },
    }),
  ),
});

/**
 * `effect.exile-until-lesser-cast-free`: "exile cards from the top of your library until you exile a legendary nonland card with lesser mana value. You may cast that card without paying
 * its mana cost. Put the rest on the bottom of your library in a random order." (Jodah, the Unifier; CR 701.13, 608.2g, 118.9, 401.4, 202.3): "lesser mana value" is than that of the
 * spell that caused the cast trigger. The card found that is not cast stays in exile. Not read: another library, no "you may", another place for the rest, "equal or lesser".
 */
export const EFFECT_EXILE_UNTIL_LESSER_CAST_FREE = defineRule<Clauses>({
  id: 'effect.exile-until-lesser-cast-free',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 401.4 (Library)',
    'CR 202.3 (Mana Value)',
  ],
  examples: [
    'exile cards from the top of your library until you exile a legendary nonland card with lesser mana value. You may cast that card without paying its mana cost. Put the rest on the bottom of your library in a random order',
    'exile cards from the top of your library until you exile a nonland card with lesser mana value. You may cast that card without paying its mana cost. Put the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'exile cards from the top of your library until you exile a legendary nonland card with lesser mana value. You may cast that card without paying its mana cost',
    'exile cards from the top of your library until you exile a legendary nonland card with lesser mana value. Cast that card without paying its mana cost. Put the rest on the bottom of your library in a random order',
    'exile cards from the top of your library until you exile a legendary nonland card with equal or lesser mana value. You may cast that card without paying its mana cost. Put the rest on the bottom of your library in a random order',
    'exile cards from the top of your library until you exile a legendary nonland card with lesser mana value. You may cast that card without paying its mana cost. Put the rest into your graveyard',
    'target opponent exiles cards from the top of their library until they exile a nonland card with lesser mana value. You may cast that card without paying its mana cost. Put the rest on the bottom of your library in a random order',
  ],
  parse: single(
    'effect.exile-until-lesser-cast-free',
    map(
      pattern(
        /exile cards from the top of your library until you exile a (legendary )?nonland card with lesser mana value\. you may cast that card without paying its mana cost\. put the rest on the bottom of your library in a random order(?![\p{L}\p{N}])/iu,
      ),
      (m) => m[1] !== undefined,
    ),
    (legendary) => ({
      verb: 'exileUntilLesserCastFree',
      args: {
        legendary: {
          kind: 'flag' as const,
          value: legendary,
          span: { start: 0, end: 0 },
          rule: 'effect.exile-until-lesser-cast-free',
        },
      },
    }),
  ),
});

/**
 * `effect.reveal-top-may-cast-same-value`: "you may reveal the top card of your library. If you do, you may cast that card without paying its mana cost if the two spells have the same
 * mana value." (Powerbalance; CR 701.20a, 608.2g, 118.9, 202.3): "the two spells" are the triggering spell and the one the card would become. The card not cast stays on top. Not read:
 * no "you may", another limit, another place for the card.
 */
export const EFFECT_REVEAL_TOP_MAY_CAST_SAME_VALUE = defineRule<Clauses>({
  id: 'effect.reveal-top-may-cast-same-value',
  family: 'effect',
  leading: ['you', 'reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 202.3 (Mana Value)',
  ],
  examples: [
    'you may reveal the top card of your library. If you do, you may cast that card without paying its mana cost if the two spells have the same mana value',
  ],
  rejects: [
    'you may reveal the top card of your library',
    'you may reveal the top card of your library. If you do, you may cast that card without paying its mana cost',
    'you may reveal the top card of your library. If you do, you may cast that card without paying its mana cost if the two spells have different mana values',
    'reveal the top card of your library. You may cast that card without paying its mana cost if the two spells have the same mana value',
    'exile the top card of your library. If you do, you may cast that card without paying its mana cost if the two spells have the same mana value',
  ],
  parse: single(
    'effect.reveal-top-may-cast-same-value',
    map(
      pattern(
        /(?:you may )?reveal the top card of your library\. if you do, you may cast that card without paying its mana cost if the two spells have the same mana value(?![\p{L}\p{N}])/iu,
      ),
      () => null,
    ),
    () => ({ verb: 'revealTopMayCastSameValue', args: {} }),
  ),
});

/**
 * `effect.player-exiles-until-cast`: "target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card without
 * paying its mana cost." with, optionally, "If you cast a creature spell this way, it gains haste and "<an ability>"" (CR 701.13, 608.2g, 118.9, 613.1f): the three sentences are one
 * instruction that `splitSentences` keeps together. The engine's `exileUntilFound` of the library of that player, then the `castFree` of the card found by the controller, with the
 * abilities the creature spell gives the permanent it becomes (`creatureGains`). Not read: another player (the target is one opponent or one player), another place, another count,
 * another way to cast it, no "you may", another rider than haste and one ability in quotes.
 */
export const EFFECT_PLAYER_EXILES_UNTIL_CAST = defineRule<Clauses>({
  id: 'effect.player-exiles-until-cast',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card without paying its mana cost. If you cast a creature spell this way, it gains haste and "At the beginning of the end step, sacrifice ~."',
    'target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card without paying its mana cost',
    'target player exiles cards from the top of their library until they exile a nonland card. You may cast that card without paying its mana cost',
    'target opponent exiles cards from the top of their library until they exile a creature card. You may cast that card without paying its mana cost. If you cast a creature spell this way, it gains haste and "At the beginning of the end step, sacrifice ~."',
  ],
  rejects: [
    'target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card',
    'target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card',
    'target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card by paying its mana cost',
    'target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. Cast that card without paying its mana cost',
    'each opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card without paying its mana cost',
    'target opponent exiles cards from their graveyard until they exile an instant, sorcery, or creature card. You may cast that card without paying its mana cost',
    'target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card without paying its mana cost. If you cast a creature spell this way, it gains haste',
    'target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card without paying its mana cost. If you cast a creature spell this way, it gains flying and "At the beginning of the end step, sacrifice ~."',
    'target opponent exiles cards from the top of their library until they exile an instant, sorcery, or creature card. You may cast that card without paying its mana cost. If you cast a creature spell this way, it gains haste and "At the beginning of the end step, sacrifice ~." Draw a card',
  ],
  parse: single(
    'effect.player-exiles-until-cast',
    sequence(
      // One player the ability targets: "target opponent" or "target player".
      satisfy(
        family<IrNoun>('noun', { only: ['noun.player'] }),
        (noun) => noun.det === 'target' && noun.anyNumber !== true,
      ),
      literal(' exiles cards from the top of their library until they exile '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal('. you may cast that card without paying its mana cost'),
      optional(
        sequence(
          literal('. if you cast a creature spell this way, it gains haste and '),
          (ctx, pos) => readQuotedAbility(ctx, pos, { mana: false }),
        ),
        null,
      ),
    ),
    ([player, , card, , rider]) => ({
      verb: 'exileUntilCastFree',
      args: {
        player,
        card: { ...card, upTo: false, plural: false },
        ...(rider === null ? {} : { quoted: rider[1] }),
      },
    }),
  ),
});

/**
 * `effect.that-player-exiles-until-cast`: "that player exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana
 * cost. Then that player puts the exiled cards that weren't cast this way on the bottom of their library in a random order." (Gríma, Saruman's Footman; CR 701.13, 608.2g, 118.9, 401.4): the
 * three sentences are one instruction that `splitSentences` keeps together. The engine's `exileUntilFound` of the library of the player the trigger is about, the `castFree` of the card found
 * by the controller, and a `moveToZone` of the cards still exiled to the bottom of that library in a random order. Not read: another player than "that player", another place, no
 * "you may", another way to cast, another place for the rest.
 */
export const EFFECT_THAT_PLAYER_EXILES_UNTIL_CAST = defineRule<Clauses>({
  id: 'effect.that-player-exiles-until-cast',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 401.4 (Library)',
  ],
  examples: [
    "that player exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then that player puts the exiled cards that weren't cast this way on the bottom of their library in a random order",
  ],
  rejects: [
    'that player exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost',
    "that player exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card. Then that player puts the exiled cards that weren't cast this way on the bottom of their library in a random order",
    "that player exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then that player puts the exiled cards that weren't cast this way into their graveyard",
    "that player exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then that player puts the exiled cards that weren't cast this way on top of their library in a random order",
    "that player exiles cards from their graveyard until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then that player puts the exiled cards that weren't cast this way on the bottom of their library in a random order",
    "target player exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then that player puts the exiled cards that weren't cast this way on the bottom of their library in a random order",
    "that player exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then that player puts the exiled cards that weren't cast this way on the bottom of their library in a random order. Draw a card",
  ],
  parse: single(
    'effect.that-player-exiles-until-cast',
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
      literal(' exiles cards from the top of their library until they exile '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal('. you may cast that card without paying its mana cost. '),
      pattern(
        /then that player puts the exiled cards that weren['’]t cast this way on the bottom of their library in a random order(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([player, , card]) => ({
      verb: 'thatPlayerExilesUntilCast',
      args: { player, card: { ...card, upTo: false, plural: false } },
    }),
  ),
});

/**
 * `effect.target-player-exiles-until-cast-bottom`: "target opponent exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without
 * paying its mana cost. Then put the exiled cards that weren't cast this way on the bottom of that library in a random order." (Chaos Wand; CR 701.13, 608.2g, 118.9, 401.4): the
 * three sentences are one instruction, kept together by the segmenter. As `effect.that-player-exiles-until-cast`, for the one player the ability targets. Not read: another player, another
 * place for the rest, the rest on top, no "you may", another way to cast, a fourth sentence.
 */
export const EFFECT_TARGET_PLAYER_EXILES_UNTIL_CAST_BOTTOM = defineRule<Clauses>({
  id: 'effect.target-player-exiles-until-cast-bottom',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 401.4 (Library)',
  ],
  examples: [
    "target opponent exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then put the exiled cards that weren't cast this way on the bottom of that library in a random order",
  ],
  rejects: [
    'target opponent exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost',
    "target opponent exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card. Then put the exiled cards that weren't cast this way on the bottom of that library in a random order",
    "target opponent exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then put the exiled cards that weren't cast this way into their graveyard",
    "target opponent exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then put the exiled cards that weren't cast this way on top of that library in a random order",
    "each opponent exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then put the exiled cards that weren't cast this way on the bottom of that library in a random order",
    "target opponent exiles cards from the top of their library until they exile an instant or sorcery card. You may cast that card without paying its mana cost. Then put the exiled cards that weren't cast this way on the bottom of that library in a random order. Draw a card",
  ],
  parse: single(
    'effect.target-player-exiles-until-cast-bottom',
    sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.player'] }),
        (noun) => noun.det === 'target' && noun.anyNumber !== true,
      ),
      literal(' exiles cards from the top of their library until they exile '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal('. you may cast that card without paying its mana cost. '),
      pattern(
        /then put the exiled cards that weren['’]t cast this way on the bottom of that library in a random order(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([player, , card]) => ({
      verb: 'thatPlayerExilesUntilCast',
      args: { player, card: { ...card, upTo: false, plural: false } },
    }),
  ),
});

/**
 * `effect.that-player-exiles-until-cast-by-paying-life`: "that player exiles cards from the top of their library until they exile a nonland card. You may cast that card by paying life equal
 * to the spell's mana value rather than paying its mana cost." (Bismuth Mindrender; CR 701.13, 608.2g, 118.9, 119.4, 202.3): the two sentences are one instruction that `splitSentences`
 * keeps together. The engine's `exileUntilFound` of the library of the player the trigger is about, then the `castFree` of the card found, asked of the controller of the ability, with
 * life equal to its mana value paid instead of its mana cost (`lifeForMana`). The cards exiled stay in exile. Not read: another player, another amount, "without paying", a rider.
 */
export const EFFECT_THAT_PLAYER_EXILES_UNTIL_CAST_FOR_LIFE = defineRule<Clauses>({
  id: 'effect.that-player-exiles-until-cast-by-paying-life',
  family: 'effect',
  leading: ['that'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 119.4 (Life)',
    'CR 202.3 (Mana Value)',
  ],
  examples: [
    "that player exiles cards from the top of their library until they exile a nonland card. You may cast that card by paying life equal to the spell's mana value rather than paying its mana cost",
    'that player exiles cards from the top of their library until they exile a nonland card. You may cast that card by paying life equal to the spell’s mana value rather than paying its mana cost',
  ],
  rejects: [
    'that player exiles cards from the top of their library until they exile a nonland card',
    "that player exiles cards from the top of their library until they exile a nonland card. You may cast that card by paying life equal to the spell's power rather than paying its mana cost",
    "that player exiles cards from the top of their library until they exile a nonland card. You may cast that card by paying life equal to twice the spell's mana value rather than paying its mana cost",
    "that player exiles cards from the top of their library until they exile a nonland card. You may cast it by paying life equal to the spell's mana value rather than paying its mana cost",
    "that player exiles cards from their graveyard until they exile a nonland card. You may cast that card by paying life equal to the spell's mana value rather than paying its mana cost",
    "that player exiles cards from the top of their library until they exile a nonland card. You may cast that card by paying life equal to the spell's mana value rather than paying its mana cost and draw a card",
  ],
  parse: single(
    'effect.that-player-exiles-until-cast-by-paying-life',
    sequence(
      family<IrNoun>('noun', { only: ['noun.that-player'] }),
      literal(' exiles cards from the top of their library until they exile '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      spanned(
        pattern(
          /\. you may cast that card by paying life equal to the spell['’]s mana value rather than paying its mana cost(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
        ),
      ),
    ),
    ([player, , card, tail]) => ({
      verb: 'exileUntilCastFree',
      args: {
        player,
        card: { ...card, upTo: false, plural: false },
        lifeInstead: {
          kind: 'flag',
          value: true,
          span: tail.span,
          rule: 'effect.that-player-exiles-until-cast-by-paying-life',
        },
      },
    }),
  ),
});

/**
 * `effect.target-player-exiles-top-x-cast-bottom`: "target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast an
 * instant or sorcery spell from among them without paying its mana cost. Then that player puts the rest on the bottom of their library in a random order." (Lieutenant Nyota Uhura; CR 701.13,
 * 608.2g, 118.9, 401.4, 201.2): the three sentences are one instruction, kept together by the segmenter. The engine's `exileTop` of the library of the one player the ability targets, the
 * `castFree` by the controller of an instant or sorcery card of the cards exiled, and a `moveToZone` of the cards still exiled to the bottom of that library in a random order. Not read:
 * another number of cards, another kind of spell, another player, no "you may", another place for the rest.
 */
export const EFFECT_TARGET_PLAYER_EXILES_TOP_X_CAST_BOTTOM = defineRule<Clauses>({
  id: 'effect.target-player-exiles-top-x-cast-bottom',
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 401.4 (Library)',
    'CR 201.2 (Name)',
  ],
  examples: [
    'target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast an instant or sorcery spell from among them without paying its mana cost. Then that player puts the rest on the bottom of their library in a random order',
  ],
  rejects: [
    'target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast an instant or sorcery spell from among them without paying its mana cost',
    'target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast a spell from among them without paying its mana cost. Then that player puts the rest on the bottom of their library in a random order',
    'target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. Cast an instant or sorcery spell from among them without paying its mana cost. Then that player puts the rest on the bottom of their library in a random order',
    'target opponent exiles the top X cards of their library, where X is the number of lands you control. You may cast an instant or sorcery spell from among them without paying its mana cost. Then that player puts the rest on the bottom of their library in a random order',
    'target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast an instant or sorcery spell from among them without paying its mana cost. Then that player puts the rest into their graveyard',
    'target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast an instant or sorcery spell from among them without paying its mana cost. Then that player puts the rest on top of their library in a random order',
    'each opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast an instant or sorcery spell from among them without paying its mana cost. Then that player puts the rest on the bottom of their library in a random order',
    'target opponent exiles the top X cards of their library, where X is the number of differently named lands you control. You may cast an instant or sorcery spell from among them without paying its mana cost. Then that player puts the rest on the bottom of their library in a random order. Draw a card',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.target-player-exiles-top-x-cast-bottom';
    const r = sequence(
      satisfy(
        family<IrNoun>('noun', { only: ['noun.player'] }),
        (noun) => noun.det === 'target' && noun.anyNumber !== true,
      ),
      literal(' exiles the top X cards of their library, where X is '),
      family<IrAmount>('amount', { only: ['amount.number-of-different-names'] }),
      literal(
        '. you may cast an instant or sorcery spell from among them without paying its mana cost. ',
      ),
      pattern(
        /then that player puts the rest on the bottom of their library in a random order(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'playerExilesTopCastBottom',
          { player: r.value[0], count: r.value[2] },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/** Registered before `effect.player-exiles-top-of-their-library`, whose phrase is a prefix of this one's. */
export const EXILE_TOP_X_CAST_EFFECT_RULES = [EFFECT_TARGET_PLAYER_EXILES_TOP_X_CAST_BOTTOM];

export const EXILE_UNTIL_CAST_EFFECT_RULES = [
  EFFECT_THAT_PLAYER_EXILES_UNTIL_CAST_FOR_LIFE,
  EFFECT_TARGET_PLAYER_EXILES_UNTIL_CAST_BOTTOM,
  EFFECT_PLAYER_EXILES_UNTIL_CAST,
  EFFECT_EXILE_UNTIL_CAST_FREE,
  EFFECT_THAT_PLAYER_EXILES_UNTIL_CAST,
  EFFECT_EXILE_UNTIL_LESSER_CAST_FREE,
  EFFECT_REVEAL_TOP_MAY_CAST_SAME_VALUE,
];
