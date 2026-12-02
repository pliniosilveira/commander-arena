/**
 * The Creative Energy deck (issue 114), Overclocked Electromancer: "Whenever this creature deals combat damage to a creature, if that creature was dealt excess damage this turn, ..."
 * (CR 120.10: excess damage is what the sources together dealt beyond lethal damage; CR 603.4: an intervening "if"). The engine's `damagedDealtExcessThisTurn`.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

/**
 * `condition.damaged-dealt-excess-this-turn`: "that creature was dealt excess damage this turn", of the creature the combat damage of the trigger was dealt to (the lowering reads it
 * only in the intervening "if" of such a trigger). Not read: "it", another span ("this combat"), "noncombat", another noun.
 */
export const CONDITION_DAMAGED_DEALT_EXCESS = defineRule<IrCondition>({
  id: 'condition.damaged-dealt-excess-this-turn',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 120.10 (Damage)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: ['that creature was dealt excess damage this turn'],
  rejects: [
    'that creature was dealt excess damage',
    'that creature was dealt damage this turn',
    'that creature was dealt excess damage this combat',
    'it was dealt excess damage this turn',
    'that player was dealt excess damage this turn',
    'that creature was dealt excess noncombat damage this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`that creature was dealt excess damage this turn${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'damagedDealtExcessThisTurn' },
        span: { start: pos, end: r.pos },
        rule: 'condition.damaged-dealt-excess-this-turn',
      },
      pos: r.pos,
    };
  },
});

export const EXCESS_DAMAGE_CONDITION_RULES = [CONDITION_DAMAGED_DEALT_EXCESS];
