/**
 * Condition of a life total below half the starting life total (Anya, Merciless Angel): "an opponent's life total is less than half their starting life total", "your life total is less
 * than half your starting life total". The engine's `lifeBelowHalfStarting` (CR 119.1, 103.4, 903.7, 611.3a): the life total of a seat against half of the life total the players started with.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.life-below-half-starting`: "an opponent's life total is less than half their starting life total", "your life total is less than half your starting life total" (CR 119.1,
 * 103.4, 903.7: a life total, and the life total each player starts the game with, 40 in Commander; half of an odd number is a fraction, CR 107.1c). The test of the opponents (some
 * opponent is below it) or of the controller. The engine's `lifeBelowHalfStarting`. Not read: "at most half", "more than half", "each opponent's" (every opponent), another player,
 * "life total is less than half of their starting life total", another number than half.
 */
export const CONDITION_LIFE_BELOW_HALF_STARTING = defineRule<IrCondition>({
  id: 'condition.life-below-half-starting',
  family: 'condition',
  leading: ['an', 'your'],
  cites: [
    'CR 119.1 (Life)',
    'CR 103.4 (Starting the Game)',
    'CR 903.7 (Commander)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: [
    "an opponent's life total is less than half their starting life total",
    'your life total is less than half your starting life total',
  ],
  rejects: [
    "an opponent's life total is at most half their starting life total",
    "an opponent's life total is more than half their starting life total",
    "an opponent's life total is less than half your starting life total",
    'your life total is less than half their starting life total',
    "each opponent's life total is less than half their starting life total",
    "an opponent's life total is less than a third of their starting life total",
    "an opponent's life total is less than half their starting life",
    "an opponent's life total is less than half their starting life total or more",
  ],
  parse: (ctx, pos) => {
    const opponent = pattern(
      /an opponent['’]s life total is less than half their starting life total(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (opponent.ok) {
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'lifeBelowHalfStarting', player: 'opponent' },
          span: { start: pos, end: opponent.pos },
          rule: 'condition.life-below-half-starting',
        },
        pos: opponent.pos,
      };
    }
    const own = pattern(
      /your life total is less than half your starting life total(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!own.ok) return own;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'lifeBelowHalfStarting' },
        span: { start: pos, end: own.pos },
        rule: 'condition.life-below-half-starting',
      },
      pos: own.pos,
    };
  },
});

/**
 * `condition.life-at-most-half-starting` (Game Over): "a player's life total is less than or equal to half their starting life total" (CR 119.1, 103.4, 903.7, 107.1c): some player
 * still in the game, the controller included, is at or below half the life total the players started with. The engine's `lifeBelowHalfStarting` with `player: any` and `orEqual`.
 * Not read: "less than half" (the other rule), "an opponent's", "each player's", "more than or equal to", another fraction, "your starting life total".
 */
export const CONDITION_LIFE_AT_MOST_HALF_STARTING = defineRule<IrCondition>({
  id: 'condition.life-at-most-half-starting',
  family: 'condition',
  leading: ['a'],
  cites: [
    'CR 119.1 (Life)',
    'CR 103.4 (Starting the Game)',
    'CR 903.7 (Commander)',
    'CR 107.1c (Numbers)',
  ],
  examples: ["a player's life total is less than or equal to half their starting life total"],
  rejects: [
    "a player's life total is less than half their starting life total",
    "an opponent's life total is less than or equal to half their starting life total",
    "each player's life total is less than or equal to half their starting life total",
    "a player's life total is greater than or equal to half their starting life total",
    "a player's life total is less than or equal to a third of their starting life total",
    "a player's life total is less than or equal to half your starting life total",
    "a player's life total is less than or equal to half their starting life",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /a player['’]s life total is less than or equal to half their starting life total(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'lifeBelowHalfStarting', player: 'any', orEqual: true },
        span: { start: pos, end: r.pos },
        rule: 'condition.life-at-most-half-starting',
      },
      pos: r.pos,
    };
  },
});

export const LIFE_BELOW_HALF_CONDITION_RULES = [
  CONDITION_LIFE_BELOW_HALF_STARTING,
  CONDITION_LIFE_AT_MOST_HALF_STARTING,
];
