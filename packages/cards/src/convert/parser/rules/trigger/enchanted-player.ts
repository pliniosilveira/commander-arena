/**
 * Trigger rules about the player an Aura enchants. Issue 160 (D-629): "Whenever enchanted player is attacked" (Curse of Bounty, CR 303.4m, 508.1, 508.1b, 603.2): once for the declaration of attackers in
 * which at least one creature was declared as attacking the player the Aura enchants (as a player: an attack on their planeswalker is not one on them). The engine's
 * `attackBatch` with `attackedEnchantedPlayer`; whoever declares the attackers. Tenuous Truce: the attacks between the Aura's controller and the player it enchants.
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.enchanted-player-attacked';

export const TRIGGER_ENCHANTED_PLAYER_ATTACKED = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['enchanted'],
  cites: [
    'CR 303.4m (Enchantments)',
    'CR 508.1 (Declare Attackers Step)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: ['enchanted player is attacked'],
  rejects: [
    'enchanted player attacks',
    'enchanted creature is attacked',
    'enchanted player is attacked by a creature',
    'enchanted players are attacked',
    'you are attacked',
    'enchanted player is attacked.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/enchanted player is attacked(?![\p{L}\p{N}])(?!\s+by\b)/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor: makeNoun(ID, { start: pos, end: pos }, 'eachPlayer', { raw: '' }),
        atLeast: 1,
        attackedEnchantedPlayer: true,
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

const TRUCE_ID = 'trigger.enchanted-opponent-attacks';

/**
 * Tenuous Truce: "When you attack enchanted opponent or a planeswalker they control or when they attack you or a planeswalker you control" (CR 303.4m, 508.1, 508.1b, 508.6,
 * 603.2c). Two events of one ability: you declare attackers and at least one attacks the player the Aura enchants or a planeswalker they control (the engine's `attackBatch` of
 * `you` with `attackedEnchantedPlayerOrPlaneswalkers`), or that player declares attackers and at least one attacks you or a planeswalker you control (`attackBatch` of `any` with
 * `byEnchantedPlayer` and `attackedYouOrPlaneswalkers`). Each triggers once for its declaration, however many creatures attack; an attack on another opponent is neither.
 * Only these words: another order, "enchanted player", a battle or a third event are not read.
 */
export const TRIGGER_ENCHANTED_OPPONENT_ATTACKS = defineRule<IrTrigger>({
  id: TRUCE_ID,
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 303.4m (Enchantments)',
    'CR 508.1b (Declare Attackers Step)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: [
    'you attack enchanted opponent or a planeswalker they control or when they attack you or a planeswalker you control',
  ],
  rejects: [
    'you attack enchanted opponent',
    'you attack enchanted opponent or a planeswalker they control',
    'you attack enchanted player or a planeswalker they control or when they attack you or a planeswalker you control',
    'you attack enchanted opponent or a planeswalker they control or when they attack you',
    'you attack enchanted opponent or a planeswalker they control or whenever they attack you or a planeswalker you control',
    'you attack enchanted opponent or a planeswalker they control or when they attack you or a planeswalker you control.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you attack enchanted opponent or a planeswalker they control or when they attack you or a planeswalker you control(?![\p{L}\p{N}.])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const theyAttack: IrTrigger = {
      kind: 'trigger',
      event: 'attackBatch',
      actor: makeNoun(TRUCE_ID, span, 'eachPlayer', { raw: '' }),
      atLeast: 1,
      byEnchantedPlayer: true,
      attackedYouOrPlaneswalkers: true,
      args: {},
      span,
      rule: TRUCE_ID,
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor: makeNoun(TRUCE_ID, span, 'you', { raw: 'you' }),
        atLeast: 1,
        attackedEnchantedPlayerOrPlaneswalkers: true,
        alternatives: [theyAttack],
        args: {},
        span,
        rule: TRUCE_ID,
      },
      pos: r.pos,
    };
  },
});

const YOU_ATTACK_ID = 'trigger.you-attack-enchanted-player';

/**
 * Archnemesis: "you attack enchanted player" (CR 303.4m, 508.1b, 603.2c): once for the declaration of attackers by the controller of the Aura in which at least one creature was declared
 * as attacking the player the Aura enchants, as a player (an attack on their planeswalker or battle is not one on them), however many creatures attack. The engine's `attackBatch` of
 * `you` with `attackedEnchantedPlayer`; "that player" in the body is the enchanted player. Not read: "enchanted opponent" (another wording, with its planeswalkers: Tenuous Truce), a
 * planeswalker, more words.
 */
export const TRIGGER_YOU_ATTACK_ENCHANTED_PLAYER = defineRule<IrTrigger>({
  id: YOU_ATTACK_ID,
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 303.4m (Enchantments)',
    'CR 508.1b (Declare Attackers Step)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: ['you attack enchanted player'],
  rejects: [
    'you attack enchanted opponent',
    'you attack enchanted player or a planeswalker they control',
    'you attack enchanted players',
    'you attack enchanted player with two or more creatures',
    'you attack enchanted player.',
    'you attack',
    'an opponent attacks enchanted player',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/you attack enchanted player(?![\p{L}\p{N}'’.])(?! (?:or|and|with)\b)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor: makeNoun(YOU_ATTACK_ID, span, 'you', { raw: 'you' }),
        atLeast: 1,
        attackedEnchantedPlayer: true,
        args: {},
        span,
        rule: YOU_ATTACK_ID,
      },
      pos: r.pos,
    };
  },
});

const PLAYER_ATTACKS_ID = 'trigger.player-attacks-enchanted-player';

/**
 * Curse of Chaos: "a player attacks enchanted player with one or more creatures" (CR 303.4m, 508.1b, 603.2c): once for each declaration of attackers in which at least one creature was
 * declared as attacking the player the Aura enchants, as a player (the card's ruling: an attack on their planeswalker is not one on them), whoever declares them, however many creatures
 * attack. The engine's `attackBatch` of any player with `attackedEnchantedPlayer`; "that attacking player" in the body is the player who declared them. Not read: another count than
 * "one or more", "or a planeswalker they control", more words.
 */
export const TRIGGER_PLAYER_ATTACKS_ENCHANTED_PLAYER = defineRule<IrTrigger>({
  id: PLAYER_ATTACKS_ID,
  family: 'trigger',
  leading: ['a'],
  cites: [
    'CR 303.4m (Enchantments)',
    'CR 508.1b (Declare Attackers Step)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: ['a player attacks enchanted player with one or more creatures'],
  rejects: [
    'a player attacks enchanted player',
    'a player attacks enchanted player with two or more creatures',
    'a player attacks enchanted player with one or more creatures or a planeswalker they control',
    'a player attacks enchanted player with one or more creatures and',
    'an opponent attacks enchanted player with one or more creatures',
    'a player attacks enchanted opponent with one or more creatures',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /a player attacks enchanted player with one or more creatures(?![\p{L}\p{N}'’])(?!\s+(?:and|or)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'attackBatch',
        actor: makeNoun(
          PLAYER_ATTACKS_ID,
          { start: pos, end: pos + 'a player'.length },
          'eachPlayer',
          {
            raw: 'a player',
          },
        ),
        atLeast: 1,
        attackedEnchantedPlayer: true,
        args: {},
        span,
        rule: PLAYER_ATTACKS_ID,
      },
      pos: r.pos,
    };
  },
});

export const ENCHANTED_PLAYER_TRIGGER_RULES = [
  TRIGGER_ENCHANTED_PLAYER_ATTACKED,
  TRIGGER_PLAYER_ATTACKS_ENCHANTED_PLAYER,
  TRIGGER_YOU_ATTACK_ENCHANTED_PLAYER,
  TRIGGER_ENCHANTED_OPPONENT_ATTACKS,
].map(quietly);
