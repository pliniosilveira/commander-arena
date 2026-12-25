/**
 * Amount rules of the Flint deck (issue 685): "for each 1 life your opponents have lost this turn" (Bloodsoaked Insight, CR 119.3, 102.2, 601.2f), the count of a spell's own cost reduction.
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'amount.for-each-opponents-life-lost';

/**
 * `amount.for-each-opponents-life-lost`: "for each 1 life your opponents have lost this turn" (CR 119.3: damage, life loss and life paid; CR 102.2: every opponent still in the game, their
 * losses added up). The engine's `opponentsLifeLostThisTurn`. Not read: another amount of life than 1, "you have lost" (`amount.the-amount-of-life-you-lost`), "an opponent", "last turn", "this
 * game", "gained".
 */
export const AMOUNT_FOR_EACH_OPPONENTS_LIFE_LOST = defineRule<IrAmount>({
  id: ID,
  family: 'amount',
  leading: ['for'],
  cites: ['CR 119.3 (Life)', 'CR 102.2 (Players)', 'CR 601.2f (Casting Spells)'],
  examples: ['for each 1 life your opponents have lost this turn'],
  rejects: [
    'for each 2 life your opponents have lost this turn',
    'for each 1 life you have lost this turn',
    'for each 1 life an opponent has lost this turn',
    'for each 1 life your opponents have lost last turn',
    'for each 1 life your opponents have lost',
    'for each 1 life your opponents have gained this turn',
    'for each life your opponents have lost this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each 1 life your opponents have lost this turn(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'opponentsLifeLostThisTurn', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-life-gained`: "for each 1 life you gained this turn" (Licia, Sanguine Tribune; CR 119.3, 601.2f): the life the controller gained this turn, not the
 * change of their life total. The engine's `lifeGainedThisTurn`. Not read: another amount of life than 1, "your opponents" or "an opponent", "lost", "last turn".
 */
export const AMOUNT_FOR_EACH_LIFE_GAINED = defineRule<IrAmount>({
  id: 'amount.for-each-life-gained',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 119.3 (Life)', 'CR 601.2f (Casting Spells)'],
  examples: ['for each 1 life you gained this turn'],
  rejects: [
    'for each 2 life you gained this turn',
    'for each 1 life you lost this turn',
    'for each 1 life an opponent gained this turn',
    'for each 1 life you gained last turn',
    'for each 1 life you gained',
    'for each life you gained this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each 1 life you gained this turn(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'lifeGainedThisTurn', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-life-gained-event`: "for each 1 life you gained" (Cradle of Vitality; CR 119.9, 603.2): the life of the gain that caused a "whenever you gain life" trigger, not
 * the life gained this turn. The engine's `triggerDamage`; the lowering refuses it outside the body of such a trigger.
 */
export const AMOUNT_FOR_EACH_LIFE_GAINED_EVENT = defineRule<IrAmount>({
  id: 'amount.for-each-life-gained-event',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 119.9 (Life)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['for each 1 life you gained'],
  rejects: [
    'for each 1 life you gained this turn',
    'for each 2 life you gained',
    'for each 1 life you lost',
    'for each life you gained',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each 1 life you gained(?! this turn)(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'triggerDamage', life: true, span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const FLINT_AMOUNT_RULES = [
  AMOUNT_FOR_EACH_OPPONENTS_LIFE_LOST,
  AMOUNT_FOR_EACH_LIFE_GAINED,
  AMOUNT_FOR_EACH_LIFE_GAINED_EVENT,
];
