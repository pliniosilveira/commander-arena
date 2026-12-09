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

export const ATTACKED_THIS_TURN_AMOUNT_RULES = [
  AMOUNT_FOR_EACH_CREATURE_ATTACKED,
  AMOUNT_FOR_EACH_OPPONENT_ATTACKED,
  AMOUNT_NUMBER_OF_OPPONENTS_ATTACKED,
];
