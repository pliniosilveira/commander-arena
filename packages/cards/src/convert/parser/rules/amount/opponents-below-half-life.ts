/**
 * Amount of the opponents below half the starting life total (Anya, Merciless Angel): "for each opponent whose life total is less than half their starting life total". The engine's
 * `playerCount` of a `lifeBelowHalfStarting` selector (CR 119.1, 102.2, 903.7, 608.2c, 611.3).
 */
import { pattern } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-opponent-below-half-life`: "for each opponent whose life total is less than half their starting life total" (CR 119.1, 102.2, 903.7, 608.2c): the opponents still in
 * the game whose life total is below half the life total the players started with, counted as the amount is read (a static ability reads it continuously, CR 611.3). The engine's
 * `playerCount` of a `lifeBelowHalfStarting` selector. Not read: "for each player", "at most half", "more than half", "your starting life total", another number than half.
 */
export const AMOUNT_FOR_EACH_OPPONENT_BELOW_HALF_LIFE = defineRule<IrAmount>({
  id: 'amount.for-each-opponent-below-half-life',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 119.1 (Life)',
    'CR 102.2 (Players)',
    'CR 903.7 (Commander)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['for each opponent whose life total is less than half their starting life total'],
  rejects: [
    'for each opponent whose life total is less than half their starting life',
    'for each opponent whose life total is more than half their starting life total',
    'for each opponent whose life total is less than half your starting life total',
    'for each player whose life total is less than half their starting life total',
    'for each opponents whose life total is less than half their starting life total',
    'for each opponent whose life total is less than a third of their starting life total',
    'for each opponent whose life total is less than half their starting life total or more',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each opponent whose life total is less than half their starting life total(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'lifeBelowHalfStarting',
      filter: { raw: ctx.text.slice(pos, r.pos) },
      upTo: false,
      plural: true,
      other: false,
      whoGroup: 'eachOpponent',
      span,
      rule: 'amount.for-each-opponent-below-half-life',
    };
    return { ok: true, value: { kind: 'playerCount', of: noun, span }, pos: r.pos };
  },
});

export const OPPONENTS_BELOW_HALF_LIFE_AMOUNT_RULES = [AMOUNT_FOR_EACH_OPPONENT_BELOW_HALF_LIFE];
