/**
 * Condition rule of the Sauron deck of issue 1123 (Bolg of the North): "if excess damage was dealt this way" ("... deals damage equal to that creature's power to another target creature.
 * If excess damage was dealt this way, amass Goblins X, where X is that excess damage.").
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `condition.excess-damage-this-way`: "excess damage was dealt this way" (CR 120.10: damage dealt to a permanent above lethal damage is excess damage; CR 608.2c: what the instruction
 * before it did). The engine's `thisWayAtLeast` of `excessDamageDealt`. Only right after a damage instruction of the same text, which the lowering checks. "Excess damage was dealt to
 * that permanent this way" (Violent Echoes, after damage to one target creature or planeswalker) is the same test: the damage was dealt to that one permanent.
 */
export const CONDITION_EXCESS_DAMAGE_THIS_WAY = defineRule<IrCondition>({
  id: 'condition.excess-damage-this-way',
  family: 'condition',
  leading: ['excess'],
  cites: ['CR 120.10 (Damage)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'excess damage was dealt this way',
    'Excess damage was dealt this way',
    'excess damage was dealt to that permanent this way',
  ],
  rejects: [
    'excess damage was dealt',
    'excess damage was dealt this turn',
    'excess damage is dealt this way',
    'damage was dealt this way',
    'excess damage was dealt to a creature this way',
    'excess damage was dealt this way and',
    'excess damage was dealt to that player this way',
    'excess damage was dealt to those permanents this way',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /excess damage was dealt (?:to that permanent )?this way(?![\p{L}\p{N}])(?! and)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'excessDamageThisWay' },
        span: { start: pos, end: r.pos },
        rule: 'condition.excess-damage-this-way',
      },
      pos: r.pos,
    };
  },
});

export const BOLG_CONDITION_RULES = [CONDITION_EXCESS_DAMAGE_THIS_WAY];
