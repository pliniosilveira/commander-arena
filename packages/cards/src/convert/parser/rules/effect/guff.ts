/**
 * Effect rules of the Planeswalker Party deck (issue 132, Guff Rewrites History): a target for each player, the chosen permanents shuffled into their owners' libraries, and each player
 * who controlled one exiling until a nonland card, which each may cast for free.
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY, permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { UNTIL_SOURCE_LEAVES } from './angels';
import { type Clauses, makeClause } from './operands';

const THEM: Omit<IrNoun, 'span' | 'rule'> = {
  kind: 'noun',
  det: 'anaphor',
  filter: { raw: 'them' },
  upTo: false,
  plural: true,
  other: false,
};

const CHOOSE_ID = 'effect.for-each-player-choose-target';

/**
 * `effect.for-each-player-choose-target`: "For each player, choose target nonenchantment, nonland permanent that player controls." (Guff Rewrites History; CR 115.1, 601.2c, 603.3d): one
 * slot with a target for each player who controls a legal one, each controlled by that player (the engine's `differentControllers` with `everyController`). It makes no effect of its own: the
 * sentences after it read the chosen permanents as "those permanents". Not read: "each opponent", "up to one", a plural, a controller stated otherwise, "choose a".
 */
export const EFFECT_FOR_EACH_PLAYER_CHOOSE_TARGET = defineRule<Clauses>({
  id: CHOOSE_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 603.3d (Handling Triggered Abilities)',
  ],
  examples: [
    'for each player, choose target nonenchantment, nonland permanent that player controls',
    'for each player, choose target creature that player controls',
  ],
  rejects: [
    'for each opponent, choose target creature that player controls',
    'for each player, choose up to one target creature that player controls',
    'for each player, choose target creatures that player controls',
    'for each player, choose target creature you control',
    'for each player, choose a creature that player controls',
    'for each player, choose target creature that player controls.',
    'for each player, choose target creature that player controls and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('for each player, choose target '),
      spanned(permanentPhrase(false, 'all')),
      pattern(new RegExp(` that player controls${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, what] = r.value;
    if (what.value.controller !== undefined || what.value.anyOf !== undefined) {
      return fail(ctx, pos);
    }
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: what.value,
      upTo: false,
      plural: true,
      other: false,
      anyNumber: true,
      differentControllers: true,
      everyController: true,
      span: what.span,
      rule: CHOOSE_ID,
    };
    return {
      ok: true,
      value: [makeClause(CHOOSE_ID, 'chooseTarget', { what: noun }, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

const SHUFFLE_ID = 'effect.those-owners-shuffle-them-in';

/**
 * `effect.those-owners-shuffle-them-in`: "Those permanents' owners shuffle them into their libraries." (Guff Rewrites History; CR 701.24, 400.3, 108.3): each permanent the sentence before
 * chose goes into its owner's library, and each owner shuffles. The engine's `moveToZone` of the targets and the `shuffle` of their owners. Not read: another group than "those
 * permanents", "their owners'" for one permanent, a destination other than the libraries, a rider.
 */
export const EFFECT_THOSE_OWNERS_SHUFFLE_THEM_IN = defineRule<Clauses>({
  id: SHUFFLE_ID,
  family: 'effect',
  leading: ['those'],
  cites: ['CR 701.24 (Shuffle)', 'CR 400.3 (General)', 'CR 108.3 (Owners and Controllers)'],
  examples: [
    'those permanents’ owners shuffle them into their libraries',
    "those permanents' owners shuffle them into their libraries",
  ],
  rejects: [
    "those permanents' owners shuffle them into their library",
    "those creatures' owners shuffle them into their libraries",
    "those permanents' owners shuffle them into their libraries and draw a card",
    "those permanents' controllers shuffle them into their libraries",
    "those permanents' owners shuffle them",
    'their owners shuffle them into their libraries',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/those permanents['’] owners shuffle them into their libraries(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = { ...THEM, span: { start: pos, end: pos + 5 }, rule: SHUFFLE_ID };
    return {
      ok: true,
      value: [makeClause(SHUFFLE_ID, 'ownersShuffleThemIn', { objects: noun }, r.value.span)],
      pos: r.pos,
    };
  },
});

const EXILE_ID = 'effect.those-controllers-exile-until-nonland';

/**
 * `effect.those-controllers-exile-until-nonland`: "Each player who controlled one of those permanents exiles cards from the top of their library until they exile a nonland card, then puts
 * the rest on the bottom of their library in a random order." (Guff Rewrites History; CR 701.13, 401.4, 101.4, 608.2h): the controllers (as they last were) of the permanents the
 * sentences before chose, in turn order, each exile from their own library until a nonland card, the nonland card is what the next sentence reads as "the nonland card they exiled" and
 * the rest go to the bottom in a random order. The engine's `exileUntilFound` with `restToBottom` over the players that `controllerOf` the targets names. Not read: another kind of
 * card, "each opponent", the rest in the graveyard or in any order.
 */
export const EFFECT_THOSE_CONTROLLERS_EXILE_UNTIL_NONLAND = defineRule<Clauses>({
  id: EXILE_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 401.4 (Library)',
    'CR 101.4 (Starting Player)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    'each player who controlled one of those permanents exiles cards from the top of their library until they exile a nonland card, then puts the rest on the bottom of their library in a random order',
  ],
  rejects: [
    'each player who controlled one of those permanents exiles cards from the top of their library until they exile a nonland card',
    'each player who controlled one of those permanents exiles cards from the top of their library until they exile a land card, then puts the rest on the bottom of their library in a random order',
    'each player who controlled one of those permanents exiles cards from the top of their library until they exile a nonland card, then puts the rest into their graveyard',
    'each player who controls one of those permanents exiles cards from the top of their library until they exile a nonland card, then puts the rest on the bottom of their library in a random order',
    'each opponent who controlled one of those permanents exiles cards from the top of their library until they exile a nonland card, then puts the rest on the bottom of their library in a random order',
    'each player exiles cards from the top of their library until they exile a nonland card, then puts the rest on the bottom of their library in a random order',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /each player who controlled one of those permanents exiles cards from the top of their library until they exile a nonland card, then puts the rest on the bottom of their library in a random order(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = { ...THEM, span: { start: pos, end: pos + 4 }, rule: EXILE_ID };
    return {
      ok: true,
      value: [
        makeClause(EXILE_ID, 'controllersExileUntilNonland', { objects: noun }, r.value.span),
      ],
      pos: r.pos,
    };
  },
});

const CAST_ID = 'effect.each-player-may-cast-exiled-nonland';

/**
 * `effect.each-player-may-cast-exiled-nonland`: "Each player may cast the nonland card they exiled without paying its mana cost." (Guff Rewrites History; CR 608.2g, 101.4, 118.9): after
 * an instruction that exiled a card for each of several players, each of them, in turn order, may cast their own card for no mana cost. The engine's `castFree` of `moved` with `perOwner`
 * and `byOwner`. Not read: a card kind besides "the nonland card", "you may", a cost.
 */
export const EFFECT_EACH_PLAYER_MAY_CAST_EXILED_NONLAND = defineRule<Clauses>({
  id: CAST_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 101.4 (Starting Player)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: ['each player may cast the nonland card they exiled without paying its mana cost'],
  rejects: [
    'each player may cast the nonland card they exiled',
    'each player may cast the land card they exiled without paying its mana cost',
    'each player may cast the nonland card they exiled without paying its mana cost.',
    'each opponent may cast the nonland card they exiled without paying its mana cost',
    'you may cast the nonland card you exiled without paying its mana cost',
    'each player may cast the nonland card they exiled without paying its mana cost and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /each player may cast the nonland card they exiled without paying its mana cost(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(CAST_ID, 'eachOwnerMayCastExiled', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const SEARCH_ID = 'effect.for-each-player-search-exile-nonland';

/**
 * `effect.for-each-player-search-exile-nonland`: "For each player, search that player's library for a nonland card and exile it, then that player shuffles." (Jace, Architect of Thought; CR 701.23a,
 * 701.24, 101.4): the controller searches the library of each player, in turn order, and exiles a nonland card from each (what is exiled is "those cards" for the sentence after it), then the
 * owner of each library shuffles. The engine's `search` of each player with `byController`. Not read: "each opponent", a card of another kind, "up to", "you search", reveal, another zone.
 */
export const EFFECT_FOR_EACH_PLAYER_SEARCH_EXILE_NONLAND = defineRule<Clauses>({
  id: SEARCH_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 701.23a (Search)',
    'CR 701.24 (Shuffle)',
    'CR 101.4 (Starting Player)',
    'CR 701.13 (Exile)',
  ],
  examples: [
    "for each player, search that player's library for a nonland card and exile it, then that player shuffles",
    'For each player, search that player’s library for a nonland card and exile it, then that player shuffles',
  ],
  rejects: [
    "for each opponent, search that player's library for a nonland card and exile it, then that player shuffles",
    "for each player, search that player's library for a land card and exile it, then that player shuffles",
    "for each player, search that player's library for a nonland card and exile it",
    "for each player, search that player's library for up to one nonland card and exile it, then that player shuffles",
    "for each player, search that player's library for a nonland card and put it into your hand, then that player shuffles",
    'for each player, search their library for a nonland card and exile it, then that player shuffles',
    "for each player, search that player's library for a nonland card and exile it, then that player shuffles and draws a card",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /for each player, search that player['’]s library for a nonland card and exile it, then that player shuffles(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(SEARCH_ID, 'searchEachExileNonland', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const CAST_FREE_ID = 'effect.may-cast-those-cards-free';

/**
 * `effect.may-cast-those-cards-free`: "You may cast those cards without paying their mana costs." (Jace, Architect of Thought; CR 608.2g, 118.9, 601.2): any number of the cards the instruction
 * before it exiled may be cast for no mana cost as this resolves, the controller choosing each in turn and stopping when they like. The engine's `castFree` of `moved` with `max` any.
 * Read only after an instruction that exiled cards. Not read: "up to", a number of cards, "this turn", another cost, "must".
 */
export const EFFECT_MAY_CAST_THOSE_CARDS_FREE = defineRule<Clauses>({
  id: CAST_FREE_ID,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 601.2 (Casting Spells)',
  ],
  examples: [
    'you may cast those cards without paying their mana costs',
    'cast those cards without paying their mana costs',
  ],
  rejects: [
    'you may cast those cards',
    'you may cast those cards without paying their mana costs this turn',
    'you may cast up to two of those cards without paying their mana costs',
    'you may cast those cards without paying their mana cost',
    'you may cast those cards without paying their mana costs and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(/(?:you may )?cast those cards without paying their mana costs(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(CAST_FREE_ID, 'castThoseCardsFree', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const EXILE_EACH_ID = 'effect.exile-per-player';

/**
 * `effect.exile-per-player`: "For each player, exile up to one target nonland permanent that player controls." (Unexplained Absence; CR 115.1, 601.2c, 603.3d): one slot that takes at
 * most one target controlled by each player, the controller of the spell included, and nobody has to be chosen. It is the engine's slot of any number of targets with different
 * controllers (`differentControllers`, any number of players at the table), read for the exile. Not read: "for each opponent" (its own rule), "up to two", no "up to" (a target for
 * every player, `everyController`), a controller stated otherwise, a rider other than "until ~ leaves the battlefield" (Battle at the Helvault; CR 610.3: the cards return when the source leaves,
 * the engine's `exile` `until`).
 */
export const EFFECT_EXILE_PER_PLAYER = defineRule<Clauses>({
  id: EXILE_EACH_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 603.3d (Handling Triggered Abilities)',
    'CR 701.13 (Exile)',
  ],
  examples: [
    'for each player, exile up to one target nonland permanent that player controls',
    'for each player, exile up to one target creature that player controls',
    'for each player, exile up to one target non-Saga, nonland permanent that player controls until ~ leaves the battlefield',
    // Vault 13: Dweller's Journey.
    'for each player, exile up to one other target enchantment or creature that player controls until ~ leaves the battlefield',
    'for each player, exile up to one other target creature that player controls',
  ],
  rejects: [
    'for each opponent, exile up to one target creature that player controls',
    'for each player, exile target creature that player controls',
    'for each player, exile up to two target creatures that player controls',
    'for each player, exile up to one target creature',
    'for each player, exile up to one other creature that player controls',
    'for each player, exile up to one target creature you control',
    'for each player, exile up to one target creature that player controls until end of turn',
    'for each player, exile up to one target creature that player controls until ~ leaves the battlefield and draw a card',
    'for each player, exile up to one target creature that player controls and draw a card',
    'for each player, destroy up to one target creature that player controls',
    'exile up to one target creature that player controls',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      // Vault 13: Dweller's Journey (CR 115.1, 109.1): "up to one other target ..." leaves the permanent with the ability out of the slot.
      pattern(/for each player, exile up to one (other )?target /iu),
      spanned(map(permanentPhrase(false, 'all'), withoutZone)),
      pattern(new RegExp(` that player controls${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [head, what] = r.value;
    const other = head[1] !== undefined;
    // "enchantment or creature" is an `anyOf` of kinds (Vault 13: Dweller's Journey); a member that names a controller is not read.
    if (
      what.value.controller !== undefined ||
      (what.value.anyOf ?? []).some((member) => member.controller !== undefined)
    ) {
      return fail(ctx, pos);
    }
    const until = UNTIL_SOURCE_LEAVES(ctx, r.pos);
    const end = until.ok ? until.pos : r.pos;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { ...what.value, zone: 'battlefield' },
      upTo: false,
      plural: true,
      other,
      anyNumber: true,
      differentControllers: true,
      span: what.span,
      rule: EXILE_EACH_ID,
    };
    return {
      ok: true,
      value: [
        makeClause(
          EXILE_EACH_ID,
          'exile',
          {
            objects: noun,
            ...(until.ok
              ? {
                  until: {
                    kind: 'flag',
                    value: true,
                    span: { start: pos, end },
                    rule: EXILE_EACH_ID,
                  },
                }
              : {}),
          },
          { start: pos, end },
        ),
      ],
      pos: end,
    };
  },
});

export const GUFF_EFFECT_RULES = [
  EFFECT_EXILE_PER_PLAYER,
  EFFECT_MAY_CAST_THOSE_CARDS_FREE,
  EFFECT_FOR_EACH_PLAYER_SEARCH_EXILE_NONLAND,
  EFFECT_FOR_EACH_PLAYER_CHOOSE_TARGET,
  EFFECT_THOSE_OWNERS_SHUFFLE_THEM_IN,
  EFFECT_THOSE_CONTROLLERS_EXILE_UNTIL_NONLAND,
  EFFECT_EACH_PLAYER_MAY_CAST_EXILED_NONLAND,
];
