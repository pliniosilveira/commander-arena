/**
 * Amount rule of the Turtle Power deck (Shellshock): "for each creature dealt damage this way" (CR 120.3, 608.2c): the creatures the `dealDamage` before it really dealt damage to.
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-dealt-damage-this-way`: "for each creature dealt damage this way" (CR 120.3, 608.2c: the creatures that took damage from the instruction before it, after
 * prevention). The engine's `thisWay` `objectsDamaged`. Not read: another noun, the plural, "this turn", a missing "this way".
 */
export const AMOUNT_FOR_EACH_DEALT_DAMAGE_THIS_WAY = defineRule<IrAmount>({
  id: 'amount.for-each-dealt-damage-this-way',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 120.3 (Damage)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['for each creature dealt damage this way'],
  rejects: [
    'for each creature dealt damage this turn',
    'for each creature dealt damage',
    'for each creatures dealt damage this way',
    'for each player dealt damage this way',
    'for each permanent dealt damage this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each creature dealt damage this way(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'thisWay',
        what: 'objectsDamaged',
        words: ['creature'],
        span: { start: pos, end: r.pos },
      },
      pos: r.pos,
    };
  },
});

export const DEALT_DAMAGE_AMOUNT_RULES = [AMOUNT_FOR_EACH_DEALT_DAMAGE_THIS_WAY];
