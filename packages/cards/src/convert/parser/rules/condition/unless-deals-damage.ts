/**
 * The "unless" of a damage instruction that its target's controller may stop by taking the damage themselves (Craig Boone, Novac Guard: "~ deals damage equal to the number of quest
 * counters on it to up to one target creature unless that creature's controller has ~ deal that much damage to them", CR 120.3, 608.2d, 608.2h). The sentence rules attach it to the one
 * damage clause it follows (`IrClause.condition`, kind `unlessDealsDamage`); the lowering reads it as the engine's `playersMay` of that player.
 */
import { literal, sequence } from '../../combinators';
import type { IrCondition, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';

const ID = 'condition.unless-controller-has-source-deal-damage';

/**
 * `condition.unless-controller-has-source-deal-damage`: "unless that creature's controller has ~ deal that much damage to them" (CR 120.3, 608.2d): the controller of the object the
 * instruction named is asked whether the source deals the same damage to them instead. Not read: another payer ("unless that player has ..."), another source ("has it deal"),
 * another amount ("that much" only), another recipient ("to you", "to it"), "unless you have ~ deal ...".
 */
export const CONDITION_UNLESS_CONTROLLER_HAS_SOURCE_DEAL_DAMAGE = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['unless'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: [
    "unless that creature's controller has ~ deal that much damage to them",
    'unless its controller has ~ deal that much damage to them',
  ],
  rejects: [
    'unless that player has ~ deal that much damage to them',
    'unless its controller has it deal that much damage to them',
    'unless its controller has ~ deal that much damage to you',
    'unless its controller has ~ deal that much damage to it',
    'unless its controller has ~ deal 3 damage to them',
    'unless you have ~ deal that much damage to them',
    'unless its controller has ~ deal that much damage',
    'unless its controllers have ~ deal that much damage to them',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('unless '),
      family<IrNoun>('noun', { only: ['noun.its-controller'] }),
      literal(' has ~ deal that much damage to them'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, who] = r.value;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'unlessDealsDamage', who },
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const UNLESS_DEALS_DAMAGE_CONDITION_RULES = [
  CONDITION_UNLESS_CONTROLLER_HAS_SOURCE_DEAL_DAMAGE,
];
