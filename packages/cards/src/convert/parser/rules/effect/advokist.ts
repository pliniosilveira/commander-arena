/**
 * Effect rule of the Blame Game deck (Orzhov Advokist): the rider after "each player may put two +1/+1 counters on a creature they control".
 */
import { pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.players-who-did-cant-attack-you';

/**
 * `effect.players-who-did-cant-attack-you`: "If a player does, creatures that player controls can't attack you or planeswalkers you control until your next turn." (CR 508.1a, 506.3,
 * 611.2a, 608.2c, 500.1): for each player who put counters on a creature they control as the instruction before it ran, the creatures that player controls (also those that arrive
 * later) can't be declared attacking the controller of the ability or the planeswalkers they control until the controller's next turn begins. The engine's `creaturesCantAttackYou`
 * with `players` of `putCountersThisWay` and `planeswalkers`. Only after an instruction that put counters; the lowering refuses it after anything else. Not read: "you" only, another
 * duration, "this turn", another group of creatures, "a player" with another verb.
 */
export const EFFECT_PLAYERS_WHO_DID_CANT_ATTACK_YOU = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 508.1a (Declare Attackers Step)',
    'CR 506.3 (Combat)',
    'CR 611.2a (Continuous Effects)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 500.1 (Beginning Phase)',
  ],
  examples: [
    "If a player does, creatures that player controls can't attack you or planeswalkers you control until your next turn",
    'if a player does, creatures that player controls can’t attack you or planeswalkers you control until your next turn',
  ],
  rejects: [
    "if a player does, creatures that player controls can't attack you or planeswalkers you control",
    "if a player does, creatures that player controls can't attack you until your next turn",
    "if a player does, creatures that player controls can't attack you or planeswalkers you control this turn",
    "if a player does, creatures they control can't attack you or planeswalkers you control until your next turn",
    "if a player does, creatures you control can't attack you or planeswalkers you control until your next turn",
    "if a player doesn't, creatures that player controls can't attack you or planeswalkers you control until your next turn",
    "if you do, creatures that player controls can't attack you or planeswalkers you control until your next turn",
    "if a player does, creatures that player controls can't attack you or planeswalkers you control until your next turn and draw a card",
  ],
  parse: single(
    ID,
    pattern(
      /if a player does, creatures that player controls can['’]t attack you or planeswalkers you control until your next turn(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'playersWhoDidCantAttackYou', args: {} }),
  ),
});

const THEY_DID_ID = 'effect.they-did-cant-attack-you-or-permanents';

/**
 * `effect.they-did-cant-attack-you-or-permanents`: "If they do, that player can't attack you or permanents you control during their next turn." (Willie Lumpkin) and "Each opponent who does
 * can't ..." (The Second Doctor) ( CR 508.1a, 506.3,
 * 611.2a, 608.2c): after an offer to a player to draw, the player who drew can't attack the controller or any permanent they control until the end of their next turn. The engine's
 * `creaturesCantAttackYou` with `players` of `actedThisWay` `drew`, `permanents` and `duringTheirNextTurn`. Only right after such an offer: the lowering refuses it after anything
 * else. Not read: "you" only, another duration, "this turn", a group other than that player, "if they don't".
 */
export const EFFECT_THEY_DID_CANT_ATTACK_YOU_OR_PERMANENTS = defineRule<Clauses>({
  id: THEY_DID_ID,
  family: 'effect',
  leading: ['if', 'each'],
  cites: [
    'CR 508.1a (Declare Attackers Step)',
    'CR 506.3 (Combat)',
    'CR 611.2a (Continuous Effects)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "If they do, that player can't attack you or permanents you control during their next turn",
    'if they do, that player can’t attack you or permanents you control during their next turn',
    // The Second Doctor, after "each player may draw a card".
    "Each opponent who does can't attack you or permanents you control during their next turn",
  ],
  rejects: [
    "if they do, that player can't attack you or permanents you control",
    "if they do, that player can't attack you during their next turn",
    "if they do, that player can't attack you or permanents you control this turn",
    "if they do, creatures that player controls can't attack you or permanents you control during their next turn",
    "if they don't, that player can't attack you or permanents you control during their next turn",
    "if a player does, that player can't attack you or permanents you control during their next turn",
    "if they do, that player can't attack you or permanents you control during their next turn and draw a card",
  ],
  parse: single(
    THEY_DID_ID,
    pattern(
      /(?:if they do, that player|each opponent who does) can['’]t attack you or permanents you control during their next turn(?![\p{L}\p{N}])/iu,
    ),
    () => ({ verb: 'theyDidCantAttackYouOrPermanents', args: {} }),
  ),
});

export const ADVOKIST_EFFECT_RULES = [
  EFFECT_PLAYERS_WHO_DID_CANT_ATTACK_YOU,
  EFFECT_THEY_DID_CANT_ATTACK_YOU_OR_PERMANENTS,
];
