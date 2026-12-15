/**
 * Amount rule of the Sneak Attack deck (Anowon, the Ruin Thief): "for each 1 damage dealt to them" (CR 120.3, 510.2, 603.2c, 701.17a).
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'amount.for-each-damage-dealt-to-them';

/**
 * `amount.for-each-damage-dealt-to-them`: "for each 1 damage dealt to them" / "to that player" (CR 120.3, 510.2, 603.2c: the damage of the combat damage event that caused the
 * trigger, which for a batch trigger is only what the sources it names dealt to that player). The engine's `triggerDamage`, which `validateCard` allows only in a trigger that carries
 * damage. Not read: another amount than 1, another recipient, "this turn", a missing "dealt".
 */
export const AMOUNT_FOR_EACH_DAMAGE_DEALT_TO_THEM = defineRule<IrAmount>({
  id: ID,
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 510.2 (Combat Damage Step)',
    'CR 603.2c (Handling Triggered Abilities)',
  ],
  examples: ['for each 1 damage dealt to them', 'for each 1 damage dealt to that player'],
  rejects: [
    'for each 2 damage dealt to them',
    'for each damage dealt to them',
    'for each 1 damage dealt to you',
    'for each 1 damage dealt to them this turn',
    'for each 1 damage dealt',
    'for each 1 damage dealt to them and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each 1 damage dealt to (?:them|that player)(?![\p{L}\p{N}])(?! this turn| and\b)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'triggerDamage', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const DAMAGE_DEALT_TO_THEM_AMOUNT_RULES = [AMOUNT_FOR_EACH_DAMAGE_DEALT_TO_THEM];
