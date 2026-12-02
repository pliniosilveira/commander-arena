/**
 * The Aetherdrift energy deck (issue 105): "where X is the amount of {E} paid this way" (CR 107.3c, 107.14, 608.2c), the number of energy counters the player paid to the "you
 * may pay one or more {E}" before it. It is the X that the payment itself announces, so it reads as the engine's `x`, which `payAnyAmount` gives its follow-up.
 */
import { type Parser, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

export const AMOUNT_WHERE_X_ENERGY_PAID = defineRule<IrAmount>({
  id: 'amount.where-x-energy-paid',
  family: 'amount',
  leading: ['where'],
  cites: [
    'CR 107.3c (Numbers and Symbols)',
    'CR 107.14 (Energy)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['where X is the amount of {E} paid this way'],
  rejects: [
    'where X is the amount of {E} paid',
    'where X is the amount of {E}',
    'where X is the amount of mana paid this way',
    'where X is the number of {E} paid this way',
    'X is the amount of {E} paid this way',
    'where X is the amount of {E}{E} paid this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/where X is the amount of \{E\} paid this way(?![\p{L}\p{N}])/u)(ctx, pos);
    if (!r.ok) return r;
    return { ok: true, value: { kind: 'x', span: { start: pos, end: r.pos } }, pos: r.pos };
  },
});

/**
 * `amount.for-each-energy-paid-or-lost`: "for each {E} you've paid or lost this turn" (Blaster Hulk, issue 114; CR 107.14: paying {E} removes an energy counter; CR 601.2f: a cost
 * reduction is counted as the cost is determined). The engine's `energyPaidOrLostThisTurn`, the energy the controller paid or lost this turn. Not read: another player ("an
 * opponent has"), only "paid" or only "lost", another span ("this game", "last turn"), several symbols ("{E}{E}").
 */
export const AMOUNT_FOR_EACH_ENERGY_PAID_OR_LOST = defineRule<IrAmount>({
  id: 'amount.for-each-energy-paid-or-lost',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 107.14 (Numbers and Symbols)', 'CR 601.2f (Casting Spells)'],
  examples: [
    "for each {E} you've paid or lost this turn",
    'for each {E} you’ve paid or lost this turn',
  ],
  rejects: [
    "for each {E} you've paid this turn",
    "for each {E} you've lost this turn",
    "for each {E} you've paid or lost",
    "for each {E} you've paid or lost this game",
    'for each {E} an opponent has paid or lost this turn',
    "for each {E}{E} you've paid or lost this turn",
    'for each {E} you have',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each \{E\} you['’]ve paid or lost this turn(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'energyPaidOrLostThisTurn', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * "the amount of {E} you have" (Razorfield Ripper, issue 114; CR 107.14, 122.1: the energy counters a player has, read as the instruction runs): the engine's `energyCounters`. A value
 * of `amount.where-x` and `amount.equal-to`. Not read: another player ("an opponent has"), "paid", "the number of {E}", several symbols.
 */
export const ENERGY_YOU_HAVE: Parser<IrAmount> = (ctx, pos) => {
  const r = pattern(/the amount of \{E\} you have(?![\p{L}\p{N}])/iu)(ctx, pos);
  return r.ok
    ? { ok: true, value: { kind: 'energyCounters', span: { start: pos, end: r.pos } }, pos: r.pos }
    : r;
};

export const ENERGY_PAID_AMOUNT_RULES = [
  AMOUNT_WHERE_X_ENERGY_PAID,
  AMOUNT_FOR_EACH_ENERGY_PAID_OR_LOST,
];
