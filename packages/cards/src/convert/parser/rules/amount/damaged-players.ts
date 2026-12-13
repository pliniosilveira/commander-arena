/**
 * The amount of the Ahoy Mateys deck, group 1 (Malcolm, Keen-Eyed Navigator): "for each opponent dealt damage".
 */
import { type Parser, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-opponent-dealt-damage`: "for each opponent dealt damage" (CR 603.2c, 120.2: the opponents that the group of sources of the trigger dealt damage to in the one
 * event). The engine's `triggerDamagedPlayerCount`, valid in a trigger of `trigger.damage-batch` "to your opponents". Not read: "for each opponent", "for each opponent who lost life",
 * "for each player dealt damage", the plural "opponents", "dealt combat damage".
 */
export const AMOUNT_FOR_EACH_OPPONENT_DEALT_DAMAGE = defineRule<IrAmount>({
  id: 'amount.for-each-opponent-dealt-damage',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 603.2c (Handling Triggered Abilities)', 'CR 120.2 (Damage)'],
  examples: ['for each opponent dealt damage'],
  rejects: [
    'for each opponent',
    'for each opponent who lost life',
    'for each player dealt damage',
    'for each opponents dealt damage',
    'for each opponent dealt combat damage',
    'for each opponent dealt damage this turn',
    'each opponent dealt damage',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each opponent dealt damage(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'triggerDamagedPlayerCount', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * "the number of opponents dealt damage this way" (Hordewing Skaab; CR 603.2c, 120.2, 608.2c): the opponents the group of sources of the trigger dealt damage to in the one event, the
 * same count as "for each opponent dealt damage" (`triggerDamagedPlayerCount`). Read as a value of `amount.equal-to`. Not read: "for each opponent", the singular "opponent", "dealt
 * damage this turn", a missing "this way".
 */
export const NUMBER_OF_OPPONENTS_DEALT_DAMAGE_THIS_WAY: Parser<IrAmount> = (ctx, pos) => {
  const r = pattern(/the number of opponents dealt (?:combat )?damage this way(?![\p{L}\p{N}])/iu)(
    ctx,
    pos,
  );
  if (!r.ok) return r;
  return {
    ok: true,
    value: { kind: 'triggerDamagedPlayerCount', span: { start: pos, end: r.pos } },
    pos: r.pos,
  };
};

/**
 * `amount.for-each-creature-blocking-it`: "for each creature blocking it" (She-Hulk, Wallbreaker: "put a +1/+1 counter on that Hero for each creature blocking it"; CR 509.1h, 506.4,
 * 608.2c): the creatures blocking the attacker a `becomesBlocked` trigger is about, counted as the instruction runs. The engine's `blockersOfTriggerSubject`, which `validateCard` allows only
 * in such a trigger. Not read: "for each creature blocking", "for each creature blocking that creature", "for each blocking creature", the plural, "for each creature that blocked it".
 */
export const AMOUNT_FOR_EACH_CREATURE_BLOCKING_IT = defineRule<IrAmount>({
  id: 'amount.for-each-creature-blocking-it',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 509.1h (Declare Blockers Step)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['for each creature blocking it'],
  rejects: [
    'for each creature blocking',
    'for each creature blocking that creature',
    'for each creatures blocking it',
    'for each creature that blocked it',
    'for each creature blocking it this turn',
    'each creature blocking it',
    'for each blocking creature',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each creature blocking it(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'blockersOfTriggerSubject', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const DAMAGED_PLAYERS_AMOUNT_RULES = [
  AMOUNT_FOR_EACH_OPPONENT_DEALT_DAMAGE,
  AMOUNT_FOR_EACH_CREATURE_BLOCKING_IT,
];
