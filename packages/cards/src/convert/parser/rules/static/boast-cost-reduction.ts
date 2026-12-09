/**
 * Static statement of the Draconic Destruction deck, group 4 (Dragonkin Berserker): "Boast abilities you activate cost {1} less to activate for each Dragon you control."
 * (CR 702.142a, 601.2f, 602.2b, 118.7). The cost of an ability is reduced like the cost of a spell: only the generic mana, never below zero.
 */
import { fail, literal, optional, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';

const ID = 'static.boast-ability-cost-reduction';

/**
 * `static.boast-ability-cost-reduction`: "Boast abilities you activate cost {1} less to activate for each Dragon you control." (CR 702.142a: a Boast ability is an activated
 * ability; CR 601.2f, 602.2b: the total cost is determined as it is activated; CR 118.7a: a reduction takes generic mana off the cost). A static ability of a permanent: the engine's
 * `abilityCostReduction` of the Boast abilities its controller activates, by a whole number of generic mana or, with "for each ...", by that count of {1}. Not read: "cost {X} less",
 * colored mana, "more", abilities your opponents activate, a Boast cost with a number other than {1} counted ("{2} less ... for each"), "to activate" missing, a count after it.
 */
export const STATIC_BOAST_ABILITY_COST_REDUCTION = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['boast'],
  cites: [
    'CR 702.142a (Boast)',
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 118.7a (Costs)',
  ],
  examples: [
    'Boast abilities you activate cost {1} less to activate for each Dragon you control.',
    'Boast abilities you activate cost {1} less to activate for each creature you control.',
    'Boast abilities you activate cost {2} less to activate.',
  ],
  rejects: [
    'Boast abilities you activate cost {1} less to activate for each Dragon you control',
    'Boast abilities you activate cost {X} less to activate.',
    'Boast abilities you activate cost {R} less to activate.',
    'Boast abilities you activate cost {0} less to activate.',
    'Boast abilities you activate cost {1} more to activate for each Dragon you control.',
    'Boast abilities you activate cost {1} less to cast for each Dragon you control.',
    'Boast abilities your opponents activate cost {1} less to activate.',
    'Boast abilities cost {1} less to activate.',
    'Boast abilities you activate cost {2} less to activate for each Dragon you control.',
    'Boast abilities you activate cost {1}{R} less to activate.',
    'Activated abilities you activate cost {1} less to activate for each Dragon you control.',
    'Crew abilities you activate cost {1} less to activate for each Dragon you control.',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      literal('boast abilities you activate cost '),
      pattern(/\{([1-9]\d*)\}/),
      literal(' less to activate'),
    )(ctx, pos);
    if (!head.ok) return head;
    const base = Number(head.value[1][1]);
    const each = optional(
      sequence(literal(' '), family<IrAmount>('amount', { only: ['amount.for-each'] })),
      null,
    )(ctx, head.pos);
    if (!each.ok) return each;
    const counted = each.value === null ? undefined : each.value[1];
    // A larger number multiplies a count in the text of some cards; only "{1} ... for each" is read.
    if (counted !== undefined && base !== 1) return fail(ctx, head.pos);
    const end = literal('.')(ctx, each.pos);
    if (!end.ok) return end;
    const amount: IrAmount = counted ?? {
      kind: 'number',
      value: base,
      span: { start: pos, end: head.pos },
    };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: ID,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'boastAbilityCostReduction', amount }],
        span: { start: pos, end: end.pos },
        rule: ID,
      },
      pos: end.pos,
    };
  },
});

export const BOAST_COST_REDUCTION_STATIC_RULES = [STATIC_BOAST_ABILITY_COST_REDUCTION];
