/**
 * Rowdy Research (issue 111): "~ costs {1} less to cast for each creature that attacked this turn." (CR 508.1: a creature attacks when it is declared as an attacker; CR 601.2f: the
 * cost is determined as the spell is cast). The engine's `creaturesAttackedThisTurn`: the different creatures any player declared as attackers this turn.
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-creature-attacked`: "for each creature that attacked this turn" (CR 508.1, 601.2f: counted as the cost is determined, once for each creature). Not read: "you
 * controlled", another span ("this combat", "last turn"), a plural "creatures", "attacking" (creatures attacking now), a creature with a quality.
 */
export const AMOUNT_FOR_EACH_CREATURE_ATTACKED = defineRule<IrAmount>({
  id: 'amount.for-each-creature-attacked',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 601.2f (Casting Spells)'],
  examples: [
    'for each creature that attacked this turn',
    'For each creature that attacked this turn',
  ],
  rejects: [
    'for each creature that attacked',
    'for each creature that attacked this combat',
    'for each creature that attacked last turn',
    'for each creature that attacked this turn.',
    'for each creatures that attacked this turn',
    'for each creature you control that attacked this turn',
    'for each creature attacking this turn',
    'for each creature that blocked this turn',
    'for each creature',
    'for each attacking creature',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each creature that attacked this turn(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'creaturesAttackedThisTurn', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-opponent-attacked` (Fast Forward): "for each opponent you attacked this turn" (CR 508.1b, 508.6, 601.2f: counted as the cost is determined, once for each opponent
 * attacked as a player, however many creatures attacked them). The engine's `opponentsAttackedThisTurn`. Not read: "that attacked you", "each player", another span, a plural
 * "opponents", "creature you attacked with", an attack on a planeswalker named by another phrase.
 */
export const AMOUNT_FOR_EACH_OPPONENT_ATTACKED = defineRule<IrAmount>({
  id: 'amount.for-each-opponent-attacked',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 601.2f (Casting Spells)',
  ],
  examples: [
    'for each opponent you attacked this turn',
    'For each opponent you attacked this turn',
  ],
  rejects: [
    'for each opponent you attacked',
    'for each opponent you attacked this combat',
    'for each opponent you attacked last turn',
    'for each opponent you attacked this turn.',
    'for each opponents you attacked this turn',
    'for each opponent that attacked you this turn',
    'for each player you attacked this turn',
    'for each opponent',
    'for each creature you attacked with this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each opponent you attacked this turn(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'opponentsAttackedThisTurn', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * `amount.number-of-opponents-attacked`: "the number of opponents you attacked this turn" (The Beacon of Kahless: "Add an amount of mana of that color equal to the number of opponents you
 * attacked this turn"; CR 508.1b, 508.6). The engine's `opponentsAttackedThisTurn`, the same count as "for each opponent you attacked this turn". Not read: "the number of opponents" alone,
 * "this combat", another span, another player ("the number of players you attacked").
 */
export const AMOUNT_NUMBER_OF_OPPONENTS_ATTACKED = defineRule<IrAmount>({
  id: 'amount.number-of-opponents-attacked',
  family: 'amount',
  leading: ['the'],
  cites: ['CR 508.1b (Declare Attackers Step)', 'CR 508.6 (Declare Attackers Step)'],
  examples: [
    'the number of opponents you attacked this turn',
    'The number of opponents you attacked this turn',
  ],
  rejects: [
    'the number of opponents you attacked',
    'the number of opponents you attacked this combat',
    'the number of opponents you attacked last turn',
    'the number of players you attacked this turn',
    'the number of opponent you attacked this turn',
    'the number of opponents',
    'the number of creatures you attacked this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/the number of opponents you attacked this turn(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'opponentsAttackedThisTurn', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-creature-dealt-combat-damage`: "for each creature you controlled that dealt combat damage to a player this turn" (Excess; CR 510.2, 120.2a, 113.7a: the creatures the
 * controller controlled as they dealt it, each once). The engine's `creaturesDealtCombatDamageThisTurn`. Not read: "you control" (creatures now), another span, "to an opponent" or
 * "to you", plural "creatures", a creature with a quality, "combat damage" left out.
 */
export const AMOUNT_FOR_EACH_CREATURE_DEALT_COMBAT_DAMAGE = defineRule<IrAmount>({
  id: 'amount.for-each-creature-dealt-combat-damage',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 510.2 (Combat Damage Step)', 'CR 120.2a (Damage)', 'CR 113.7a (Abilities)'],
  examples: [
    'for each creature you controlled that dealt combat damage to a player this turn',
    'For each creature you controlled that dealt combat damage to a player this turn',
  ],
  rejects: [
    'for each creature you controlled that dealt combat damage to a player',
    'for each creature you control that dealt combat damage to a player this turn',
    'for each creature you controlled that dealt combat damage to an opponent this turn',
    'for each creature you controlled that dealt combat damage to a player this combat',
    'for each creature you controlled that dealt damage to a player this turn',
    'for each creature you controlled that dealt combat damage to a player this turn.',
    'for each creatures you controlled that dealt combat damage to a player this turn',
    'for each creature that dealt combat damage to a player this turn',
    'for each creature you controlled',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each creature you controlled that dealt combat damage to a player this turn(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'creaturesDealtCombatDamageThisTurn', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-opponent-you-attacked` (Rose, Cutthroat Raider): "for each opponent you attacked", said in an ability that already speaks of this turn ("At end of combat on your
 * turn, if you attacked this turn, create a Junk token for each opponent you attacked") (CR 508.1b, 508.6, 603.4: counted as the ability resolves, once for each opponent attacked as
 * a player this turn, however many creatures attacked them). The engine's `opponentsAttackedThisTurn`. Not read: another span ("this combat", "last turn", "this turn" is the rule
 * above's), "with" a creature, "that attacked you", "each player", a plural "opponents".
 */
export const AMOUNT_FOR_EACH_OPPONENT_YOU_ATTACKED = defineRule<IrAmount>({
  id: 'amount.for-each-opponent-you-attacked',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: ['for each opponent you attacked', 'For each opponent you attacked'],
  rejects: [
    'for each opponent you attacked this turn',
    'for each opponent you attacked this combat',
    'for each opponent you attacked last turn',
    'for each opponent you attacked with a creature',
    'for each opponents you attacked',
    'for each opponent that attacked you',
    'for each player you attacked',
    'for each opponent',
    'for each creature you attacked with',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each opponent you attacked(?![\p{L}\p{N}])(?! (?:this|last|with|during|in|and|or|that)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'opponentsAttackedThisTurn', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const ATTACKED_THIS_TURN_AMOUNT_RULES = [
  AMOUNT_FOR_EACH_CREATURE_ATTACKED,
  AMOUNT_FOR_EACH_CREATURE_DEALT_COMBAT_DAMAGE,
  AMOUNT_FOR_EACH_OPPONENT_ATTACKED,
  AMOUNT_NUMBER_OF_OPPONENTS_ATTACKED,
  AMOUNT_FOR_EACH_OPPONENT_YOU_ATTACKED,
];
