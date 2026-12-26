/**
 * Replacement rules of the Masters of Evil deck (issues 1282-1290), group "masters".
 */
import { pattern } from '../../combinators';
import type { IrAbility, IrClause, IrFlag, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { replacement } from './shared';

const HOST_ID = 'replacement.enchanted-deals-double-combat';

/**
 * `replacement.enchanted-deals-double-combat`: "If enchanted creature would deal combat damage to a permanent or player, it deals double that damage instead." (The Sound of Drums;
 * CR 614.1a, 120.2a, 303.4): the engine's `damageDouble` of the combat damage of the creature the Aura is attached to. Not read: another creature, noncombat damage, another
 * recipient or another factor.
 */
export const REPLACEMENT_ENCHANTED_DEALS_DOUBLE = defineRule<IrAbility>({
  id: HOST_ID,
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 120.2a (Damage)', 'CR 303.4 (Auras)'],
  examples: [
    'If enchanted creature would deal combat damage to a permanent or player, it deals double that damage instead.',
  ],
  rejects: [
    'If enchanted creature would deal damage to a permanent or player, it deals double that damage instead.',
    'If enchanted creature would deal combat damage to a player, it deals double that damage instead.',
    'If enchanted creature would deal combat damage to a permanent or player, it deals triple that damage instead.',
    'If equipped creature would deal combat damage to a permanent or player, it deals double that damage instead.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /if enchanted creature would deal combat damage to a permanent or player, it deals double that damage instead\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const sources: IrNoun = {
      kind: 'noun',
      det: 'enchanted',
      filter: { raw: 'enchanted creature', types: ['creature'] },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: HOST_ID,
    };
    const flag: IrFlag = { kind: 'flag', value: true, span, rule: HOST_ID };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageDouble',
      args: { sources, enchantedHost: flag },
      optional: false,
      span,
      rule: HOST_ID,
    };
    return { ok: true, value: replacement(HOST_ID, span, event), pos: r.pos };
  },
});

export const TEN_MASTERS_REPLACEMENT_RULES = [REPLACEMENT_ENCHANTED_DEALS_DOUBLE];
