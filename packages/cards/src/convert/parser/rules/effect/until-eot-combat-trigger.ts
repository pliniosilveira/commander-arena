/**
 * "Until end of turn, whenever a Salamander deals combat damage to a player, it deals that much damage to target creature that player controls." (The Sea Devils; CR 603.7,
 * 603.7c, 510.3a, 514.2): a delayed triggered ability that lasts the turn and has a target of its own, chosen as it triggers (CR 603.3d). The part after "until end of turn, " is
 * read as a triggered ability of its own, as `effect.until-next-turn-self-gains-trigger` does; the lowering is in `lower/granted-ability.ts`.
 */
import { fail, pattern } from '../../combinators';
import type { IrQuotedAbility } from '../../ir/types';
import { parseAbility } from '../../parse-ability';
import { segment } from '../../segment';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.until-eot-combat-damage-trigger';

export const EFFECT_UNTIL_EOT_COMBAT_DAMAGE_TRIGGER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.3d (Handling Triggered Abilities)',
    'CR 510.3a (Combat Damage Step)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'Until end of turn, whenever a Salamander deals combat damage to a player, it deals that much damage to target creature that player controls',
  ],
  rejects: [
    'Until end of turn, whenever a Salamander deals combat damage to a player, draw a card',
    'Until your next turn, whenever a Salamander deals combat damage to a player, it deals that much damage to target creature that player controls',
    'Until end of turn, whenever a Salamander attacks, it deals 1 damage to target creature',
  ],
  parse: (ctx, pos) => {
    const lead = pattern(/until end of turn, (?=whenever )/iu)(ctx, pos);
    if (!lead.ok) return lead;
    const rest = /^[^.]+/u.exec(ctx.text.slice(lead.pos));
    // Only an ability with a target of its own: one without is read by the sentence rules that need none.
    if (rest === null || !/\btarget\b/iu.test(rest[0])) return fail(ctx, pos);
    const written = rest[0];
    const end = lead.pos + written.length;
    const outcome = parseAbility(segment(`${written}.`, 'permanent'), ctx.rules);
    if (!outcome.ok) return fail(ctx, pos);
    const [ability, ...more] = outcome.abilities;
    if (
      ability?.kind !== 'triggered' ||
      more.length > 0 ||
      ability.trigger.event !== 'dealsCombatDamage'
    ) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end };
    const quoted: IrQuotedAbility = { kind: 'quoted', ability, span, rule: ID, text: written };
    return {
      ok: true,
      value: [makeClause(ID, 'combatDamageTriggerThisTurn', { ability: quoted }, span)],
      pos: end,
    };
  },
});

export const UNTIL_EOT_COMBAT_TRIGGER_EFFECT_RULES = [EFFECT_UNTIL_EOT_COMBAT_DAMAGE_TRIGGER];
