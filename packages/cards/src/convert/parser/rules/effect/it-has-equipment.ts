/**
 * "It has indestructible, \"Equipped creature gets +5/+5 and has double strike,\" and equip {0}." (Nahiri, the Lithomancer; CR 111.4, 113.1, 301.5, 702.6a, 702.12): what the
 * Equipment token the sentence before created has: a keyword of its own, the one static ability in quotes (about the creature it is attached to) and an equip ability.
 */
import { literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause, single } from './operands';

export const EFFECT_IT_HAS_EQUIPMENT_ABILITIES = defineRule<Clauses>({
  id: 'effect.it-has-equipment-abilities',
  family: 'effect',
  leading: ['it'],
  cites: [
    'CR 111.4 (Tokens)',
    'CR 301.5 (Artifacts)',
    'CR 702.6a (Equip)',
    'CR 702.12 (Indestructible)',
  ],
  examples: [
    'it has indestructible, "Equipped creature gets +5/+5 and has double strike," and equip {0}',
    'It has indestructible, "Equipped creature gets +2/+0," and equip {3}',
  ],
  rejects: [
    'it has indestructible and equip {0}',
    'it has "Equipped creature gets +2/+0," and equip {3}',
    'it has flying, "Equipped creature gets +2/+0," and equip {3}',
    'it has indestructible, "Equipped creature gets +2/+0," and equip {X}',
    'it has indestructible, "Equipped creature gets +2/+0," and equip Pirate {3}',
    'it has indestructible, "Equipped creature gets +2/+0"',
    'it has indestructible, "Equipped creature gets +2/+0," and equip {3} and flying',
  ],
  parse: single(
    'effect.it-has-equipment-abilities',
    map(
      spanned(
        sequence(
          pattern(/it has indestructible, /iu),
          (ctx, pos) => readQuotedAbility(ctx, pos, { mana: false, statics: true }),
          literal(' and equip '),
          satisfy(
            family<IrCost>('cost', { only: ['cost.mana'] }),
            (cost) =>
              cost.kind === 'mana' && cost.symbols.every((s) => /^(\d+|[WUBRGC])$/u.test(s)),
          ),
        ),
      ),
      ({ span, value: [, quoted, , cost] }) => ({ span, quoted, cost }),
    ),
    ({ span, quoted, cost }) => ({
      verb: 'hasAbility',
      args: {
        ability: quoted,
        keywords: {
          kind: 'keywordList',
          names: [
            'indestructible',
            `equip ${cost.kind === 'mana' ? cost.symbols.map((s) => `{${s}}`).join('') : ''}`,
          ],
          span,
          rule: 'effect.it-has-equipment-abilities',
        },
      },
    }),
  ),
});

export const IT_HAS_EQUIPMENT_RULES = [EFFECT_IT_HAS_EQUIPMENT_ABILITIES];
