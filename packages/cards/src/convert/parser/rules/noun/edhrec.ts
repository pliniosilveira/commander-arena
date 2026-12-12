/**
 * Noun rules of the Vraska EDHREC deck (stage P64, D-217): "creature tokens you control" (CR 111.1, 110.1), the subject of a static ability such as "Creature
 * tokens you control have haste."
 */
import { pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { NO_PARTS, toFilter } from './phrases';

/**
 * `noun.token-permanents`: "creature tokens you control", "tokens you control", "attacking tokens you control" (Neyali, Suns' Vanguard; CR 506.4: attacking is a state of the
 * creature in combat): a plural group of the controller's tokens, with or without the card type "creature" (CR 111.1: a token is a permanent that is not represented by a card).
 * The group is whatever matches at any moment, as for `noun.plain-permanents`. Not read: "nontoken", another type word ("artifact tokens"), "other", the singular, "target
 * tokens", a controller other than "you".
 */
export const NOUN_TOKEN_PERMANENTS = defineRule<IrNoun>({
  id: 'noun.token-permanents',
  family: 'noun',
  leading: ['creature', 'tokens', 'attacking'],
  cites: ['CR 111.1 (Tokens)', 'CR 110.1 (Permanents)', 'CR 611.2c (Continuous Effects)'],
  examples: [
    'creature tokens you control',
    'tokens you control',
    'attacking tokens you control',
    'attacking creature tokens you control',
  ],
  rejects: [
    'creature token you control',
    'artifact tokens you control',
    'other creature tokens you control',
    'creature tokens your opponents control',
    'creature tokens',
    'target creature tokens',
    'nontoken creatures you control',
    'attacking tokens',
    'attacking artifact tokens you control',
    'other attacking tokens you control',
    'attacking token you control',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.token-permanents',
    (ctx, pos) => {
      const r = sequence(
        pattern(/(attacking )?(creature )?tokens you control(?![\p{L}\p{N}'’])/iu),
      )(ctx, pos);
      if (!r.ok) return r;
      const attacking = /^attacking/iu.test(r.value[0][0]);
      const creature = /^(?:attacking )?creature/iu.test(r.value[0][0]);
      return {
        ok: true,
        value: toFilter(
          'battlefield',
          {
            ...NO_PARTS,
            token: true,
            controller: 'you',
            ...(attacking ? { attacking: true } : {}),
            types: creature ? ['creature'] : [],
          },
          r.value[0][0],
        ),
        pos: r.pos,
      };
    },
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

/**
 * `noun.attacking-opponents`: "creatures attacking your opponents and/or planeswalkers they control" (CR 508.1b, 506.3, 611.2c): the creatures declared as
 * attackers of an opponent of the controller as a player, or of a planeswalker or battle an opponent controls; a group fixed as the effect resolves. The
 * engine's `ObjectFilter.attackingOpponents`. Not read: "attacking you", "attacking players", the singular, one of the two kinds of target alone.
 */
export const NOUN_ATTACKING_OPPONENTS = defineRule<IrNoun>({
  id: 'noun.attacking-opponents',
  family: 'noun',
  leading: ['creatures'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 506.3 (Combat Phase)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: ['creatures attacking your opponents and/or planeswalkers they control'],
  rejects: [
    'creatures attacking your opponents',
    'creatures attacking you',
    'creatures attacking players',
    'creature attacking your opponents and/or planeswalkers they control',
    'creatures attacking your opponents and planeswalkers they control',
    'creatures attacking an opponent and/or planeswalkers they control',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.attacking-opponents',
    (ctx, pos) => {
      const r = pattern(
        /creatures attacking your opponents and\/or planeswalkers they control(?![\p{L}\p{N}'’])/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: {
          zone: 'battlefield',
          types: ['creature'],
          attackingOpponents: true,
          raw: r.value[0],
        },
        pos: r.pos,
      };
    },
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

/**
 * `noun.each-other-attacking-opponent`: "each other creature that's attacking one of your opponents" (CR 508.1b, 611.2c, D-650): the creatures declared as attackers
 * of an opponent of the controller as a player (one at a planeswalker or a battle is not), but one. In an ability that triggers on a creature, the "other" is that
 * creature (the lowering says so). Not read: "attacking your opponents", "creatures", "each creature", a controller word, "that are attacking", "one of the opponents".
 */
export const NOUN_EACH_OTHER_ATTACKING_OPPONENT = defineRule<IrNoun>({
  id: 'noun.each-other-attacking-opponent',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 506.3 (Combat Phase)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: ["each other creature that's attacking one of your opponents"],
  rejects: [
    "each creature that's attacking one of your opponents",
    "each other creature that's attacking your opponents",
    "each other creature that's attacking you",
    "each other creature that's attacking one of your opponents or planeswalkers they control",
    "each other creatures that's attacking one of your opponents",
    "each other creature that's attacking an opponent",
    "each other creature that's attacking one of you",
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.each-other-attacking-opponent',
    (ctx, pos) => {
      const r = pattern(
        /each other creature that['’]s attacking one of your opponents(?![\p{L}\p{N}'’])/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: {
          zone: 'battlefield',
          types: ['creature'],
          attackingOpponents: 'players',
          raw: r.value[0],
        },
        pos: r.pos,
      };
    },
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: true,
    }),
  ),
});

/**
 * `noun.attacking-opponent-players`: "creatures attacking your opponents" (Blast-Furnace Hellkite, CR 508.1b, 506.3, D-650): the creatures declared as attackers of an opponent of the
 * controller as a player, whoever controls them (one at a planeswalker or a battle is not). The engine's `ObjectFilter.attackingOpponents: 'players'`. UNVERIFIED against the ruling
 * of 2022-10-14, which the card's text and the task named but this repository does not hold. Not read: "and/or planeswalkers they control" (`noun.attacking-opponents`), "attacking you",
 * "attacking players", the singular, another controller word.
 */
export const NOUN_ATTACKING_OPPONENT_PLAYERS = defineRule<IrNoun>({
  id: 'noun.attacking-opponent-players',
  family: 'noun',
  leading: ['creatures'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 506.3 (Combat Phase)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: ['creatures attacking your opponents'],
  rejects: [
    'creatures attacking your opponents and/or planeswalkers they control',
    'creatures attacking your opponents and planeswalkers they control',
    'creatures attacking you',
    'creatures attacking players',
    'creature attacking your opponents',
    'creatures attacking an opponent',
    'creatures attacking your opponent',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.attacking-opponent-players',
    (ctx, pos) => {
      const r = pattern(
        /creatures attacking your opponents(?! and(?:\/or)? planeswalkers)(?![\p{L}\p{N}'’])/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: {
          zone: 'battlefield',
          types: ['creature'],
          attackingOpponents: 'players',
          raw: r.value[0],
        },
        pos: r.pos,
      };
    },
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

/**
 * `noun.attacking-chosen-player`: "creatures attacking the last chosen player" (Triarch Stalker, CR 508.1b, 607.2d): the creatures declared as attackers of the player the permanent
 * chose last, as a player (one at a planeswalker or a battle is not). The engine's `ObjectFilter.attackingChosenPlayer`. Not read: "attacking you", "attacking your opponents",
 * "the chosen player" (a player chosen as it entered), the singular, another word for the player.
 */
export const NOUN_ATTACKING_CHOSEN_PLAYER = defineRule<IrNoun>({
  id: 'noun.attacking-chosen-player',
  family: 'noun',
  leading: ['creatures'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 607.2d (Linked Abilities)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: ['creatures attacking the last chosen player'],
  rejects: [
    'creatures attacking the chosen player',
    'creatures attacking you',
    'creatures attacking your opponents',
    'creature attacking the last chosen player',
    'creatures attacking the last chosen opponent',
  ],
  parse: node<IrFilter, IrNoun>(
    'noun.attacking-chosen-player',
    (ctx, pos) => {
      const r = pattern(/creatures attacking the last chosen player(?![\p{L}\p{N}'’])/iu)(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: {
          zone: 'battlefield',
          types: ['creature'],
          attackingChosenPlayer: true,
          raw: r.value[0],
        },
        pos: r.pos,
      };
    },
    (filter) => ({
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

export const EDHREC_NOUN_RULES = [
  NOUN_TOKEN_PERMANENTS,
  NOUN_ATTACKING_OPPONENTS,
  NOUN_ATTACKING_OPPONENT_PLAYERS,
];

/** Before `noun.each-permanent`, which would stop after "each other creature" (D-650). */
export const EDHREC_EARLY_NOUN_RULES = [
  NOUN_EACH_OTHER_ATTACKING_OPPONENT,
  NOUN_ATTACKING_CHOSEN_PLAYER,
];
