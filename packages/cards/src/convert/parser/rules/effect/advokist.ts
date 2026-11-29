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

export const ADVOKIST_EFFECT_RULES = [EFFECT_PLAYERS_WHO_DID_CANT_ATTACK_YOU];
