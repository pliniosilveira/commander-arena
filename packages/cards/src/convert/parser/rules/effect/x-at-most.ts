/**
 * Effect rule of Mortarion, Daemon Primarch (deck support issue 163): the sentence that limits the X of an offer to pay {X} made just before it.
 *
 * - `effect.x-cant-exceed-life-lost`: "X can't be greater than the amount of life you lost this turn." (CR 107.3f, 118.1, 119.3): the most the controller may pay for the X of "you may pay {X}.
 *   If you do, ...". No instruction of its own: the lowering of the sentences reads the offer, the "If you do" after it and this limit as one engine `payAnyAmount` with `atMost`; anywhere
 *   else it is read and not run.
 * - `effect.x-cant-exceed-life-gained`: "X can't be greater than the amount of life you gained this turn." (Shanna, Purifying Blade; CR 107.3f, 118.1, 119.3): the same limit, of the life
 *   the controller gained this turn.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { HISTORY_VALUE } from '../amount/history';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

export const EFFECT_X_CANT_EXCEED_LIFE_LOST = defineRule<Clauses>({
  id: 'effect.x-cant-exceed-life-lost',
  family: 'effect',
  leading: ['x'],
  cites: [
    'CR 107.3f (Numbers and Symbols)',
    'CR 118.1 (Costs)',
    'CR 119.3 (Life)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ["X can't be greater than the amount of life you lost this turn"],
  rejects: [
    "X can't be greater than the amount of life you gained this turn",
    "X can't be greater than the amount of life an opponent lost this turn",
    "X can't be greater than 3",
    "X can't be less than the amount of life you lost this turn",
    'X is the amount of life you lost this turn',
    "X can't be greater than the amount of life you lost this turn and draw a card",
    "Y can't be greater than the amount of life you lost this turn",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/X can['’]t be greater than /u),
      HISTORY_VALUE,
      pattern(/(?! and(?![\p{L}\p{N}]))(?![\p{L}\p{N}])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const amount: IrAmount = r.value[1];
    if (amount.kind !== 'controllerLifeLostThisTurn') return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause('effect.x-cant-exceed-life-lost', 'xAtMost', { atMost: amount }, amount.span),
      ],
      pos: r.pos,
    };
  },
});

export const EFFECT_X_CANT_EXCEED_LIFE_GAINED = defineRule<Clauses>({
  id: 'effect.x-cant-exceed-life-gained',
  family: 'effect',
  leading: ['x'],
  cites: [
    'CR 107.3f (Numbers and Symbols)',
    'CR 118.1 (Costs)',
    'CR 119.3 (Life)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ["X can't be greater than the amount of life you gained this turn"],
  rejects: [
    "X can't be greater than the amount of life you lost this turn",
    "X can't be greater than the amount of life you gained",
    "X can't be greater than the amount of life an opponent gained this turn",
    "X can't be less than the amount of life you gained this turn",
    "X can't be greater than the amount of life you gained this turn and draw a card",
    "Y can't be greater than the amount of life you gained this turn",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/X can['’]t be greater than /u),
      HISTORY_VALUE,
      pattern(/(?! and(?![\p{L}\p{N}]))(?![\p{L}\p{N}])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const amount: IrAmount = r.value[1];
    if (amount.kind !== 'lifeGainedThisTurn') return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause('effect.x-cant-exceed-life-gained', 'xAtMost', { atMost: amount }, amount.span),
      ],
      pos: r.pos,
    };
  },
});

export const X_AT_MOST_EFFECT_RULES = [
  EFFECT_X_CANT_EXCEED_LIFE_LOST,
  EFFECT_X_CANT_EXCEED_LIFE_GAINED,
].map(quietly);
