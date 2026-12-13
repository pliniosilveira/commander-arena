/**
 * Keyword rule of the Buckle Up deck (issue 176): "Enchant creature or Vehicle" (Swift Reconfiguration).
 */
import { pattern } from '../../combinators';
import type { IrKeyword, IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';

const ID = 'keyword.enchant-creature-or-vehicle';

/**
 * `keyword.enchant-creature-or-vehicle`: "Enchant creature or Vehicle" (CR 702.5a, 303.4a, 205.3g: the Aura spell can target, and the Aura can stay attached to, a creature or a
 * permanent that is a Vehicle). The engine's `enchant` keyword over those two. Not read: another list, another order, a full stop, a controller.
 */
export const KEYWORD_ENCHANT_CREATURE_OR_VEHICLE = defineRule<readonly IrKeyword[]>({
  id: ID,
  family: 'keyword',
  leading: ['enchant'],
  cites: ['CR 702.5a (Enchant)', 'CR 303.4a (Enchantments)', 'CR 205.3g (Subtypes)'],
  examples: ['Enchant creature or Vehicle', 'enchant creature or Vehicle'],
  rejects: [
    'Enchant creature or Vehicle.',
    'Enchant creature or vehicle',
    'Enchant Vehicle or creature',
    'Enchant creature or Vehicle you control',
    'Enchant creature or Food',
    'Enchant creature, Vehicle',
    'Enchant creature or Vehicles',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/[Ee]nchant creature or Vehicle(?![\p{L}\p{N}'’.])/u))(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        raw: 'creature or Vehicle',
        anyOf: [
          { types: ['creature'], raw: 'creature' },
          { subtypes: ['Vehicle'], raw: 'Vehicle' },
        ],
      },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: [{ kind: 'keyword', name: 'enchant', params: [what], span, rule: ID }],
      pos: r.pos,
    };
  },
});

export const ENCHANT_CREATURE_OR_VEHICLE_KEYWORD_RULES = [KEYWORD_ENCHANT_CREATURE_OR_VEHICLE];
