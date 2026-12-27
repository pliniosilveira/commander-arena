/**
 * Static statements of the Timeless Wisdom deck, cycling costs: "Cycling abilities you activate cost {1} less to activate." (Fluctuator), "You may pay {1} rather than pay the cycling cost
 * of the first card you cycle each turn." (Gavi, Nest Warden) and "You may pay {0} rather than pay cycling costs." (New Perspectives, with its "As long as ..." clause read before it).
 * CR 702.29a (Cycling), 118.9 (Alternative Costs), 118.7a (a reduction takes generic mana off the cost), 601.2f, 602.2b.
 */
import { literal, optional, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule } from '../registry';

/** The subject of these statements is the controller: "you". */
function youSubject(rule: string, at: number): IrNoun {
  return {
    kind: 'noun',
    det: 'you',
    filter: { raw: 'you' },
    upTo: false,
    plural: false,
    other: false,
    span: { start: at, end: at },
    rule,
  };
}

const REDUCTION = 'static.cycling-ability-cost-reduction';

/**
 * `static.cycling-ability-cost-reduction`: "Cycling abilities you activate cost {1} less to activate." (CR 702.29a: Cycling is an activated ability; CR 601.2f, 602.2b: the total cost is
 * determined as it is activated; CR 118.7a: only generic mana). Not read: a colored or {X} reduction, "more", another player's abilities, "to cast", a count after it.
 */
export const STATIC_CYCLING_ABILITY_COST_REDUCTION = defineRule<IrStatic>({
  id: REDUCTION,
  family: 'static',
  leading: ['cycling'],
  cites: [
    'CR 702.29a (Cycling)',
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 118.7a (Costs)',
  ],
  examples: [
    'Cycling abilities you activate cost {1} less to activate.',
    'Cycling abilities you activate cost {2} less to activate.',
  ],
  rejects: [
    'Cycling abilities you activate cost {1} less to activate',
    'Cycling abilities you activate cost {X} less to activate.',
    'Cycling abilities you activate cost {R} less to activate.',
    'Cycling abilities you activate cost {0} less to activate.',
    'Cycling abilities you activate cost {1} more to activate.',
    'Cycling abilities you activate cost {1} less to cast.',
    'Cycling abilities your opponents activate cost {1} less to activate.',
    'Cycling abilities cost {1} less to activate.',
    'Cycling abilities you activate cost {1}{R} less to activate.',
    'Cycling abilities you activate cost {1} less to activate for each Dragon you control.',
    'Boast abilities you activate cost {1} less to activate.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('cycling abilities you activate cost '),
      pattern(/\{([1-9]\d*)\}/),
      literal(' less to activate.'),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youSubject(REDUCTION, pos),
        effects: [{ kind: 'cyclingAbilityCostReduction', amount: Number(r.value[1][1]) }],
        span: { start: pos, end: r.pos },
        rule: REDUCTION,
      },
      pos: r.pos,
    };
  },
});

const NINJUTSU_REDUCTION = 'static.ninjutsu-ability-cost-reduction';

/**
 * `static.ninjutsu-ability-cost-reduction`: "Ninjutsu abilities you activate cost {1} less to activate." (Silver-Fur Master; CR 702.49a: Ninjutsu is an activated ability; CR 601.2f,
 * 602.2b, 118.7a: only generic mana). The engine's `abilityCostReduction` of `ninjutsu`. Not read: a colored or {X} reduction, "more", another player's abilities, a count after it.
 */
export const STATIC_NINJUTSU_ABILITY_COST_REDUCTION = defineRule<IrStatic>({
  id: NINJUTSU_REDUCTION,
  family: 'static',
  leading: ['ninjutsu'],
  cites: [
    'CR 702.49a (Ninjutsu)',
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 118.7a (Costs)',
  ],
  examples: [
    'Ninjutsu abilities you activate cost {1} less to activate.',
    'Ninjutsu abilities you activate cost {2} less to activate.',
  ],
  rejects: [
    'Ninjutsu abilities you activate cost {1} less to activate',
    'Ninjutsu abilities you activate cost {X} less to activate.',
    'Ninjutsu abilities you activate cost {U} less to activate.',
    'Ninjutsu abilities you activate cost {0} less to activate.',
    'Ninjutsu abilities you activate cost {1} more to activate.',
    'Ninjutsu abilities your opponents activate cost {1} less to activate.',
    'Ninjutsu abilities you activate cost {1} less to activate for each Ninja you control.',
    'Ninjutsu {1}{U}',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('ninjutsu abilities you activate cost '),
      pattern(/\{([1-9]\d*)\}/),
      literal(' less to activate.'),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youSubject(NINJUTSU_REDUCTION, pos),
        effects: [{ kind: 'ninjutsuAbilityCostReduction', amount: Number(r.value[1][1]) }],
        span: { start: pos, end: r.pos },
        rule: NINJUTSU_REDUCTION,
      },
      pos: r.pos,
    };
  },
});

const UNLOCK_REDUCTION = 'static.unlock-cost-reduction';

/**
 * `static.unlock-cost-reduction`: "Unlock costs you pay cost {1} less." (Inquisitive Glimmer; CR 709.5e: unlocking a door is a special action whose cost is the half's mana cost; CR 601.2f,
 * 118.7a: only generic mana). The engine's `abilityCostReduction` of `unlock`. Not read: a colored or {X} reduction, "more", another player, a count after it.
 */
export const STATIC_UNLOCK_COST_REDUCTION = defineRule<IrStatic>({
  id: UNLOCK_REDUCTION,
  family: 'static',
  leading: ['unlock'],
  cites: ['CR 709.5e (Split Cards)', 'CR 601.2f (Casting Spells)', 'CR 118.7a (Costs)'],
  examples: ['Unlock costs you pay cost {1} less.', 'Unlock costs you pay cost {2} less.'],
  rejects: [
    'Unlock costs you pay cost {1} less',
    'Unlock costs you pay cost {U} less.',
    'Unlock costs you pay cost {0} less.',
    'Unlock costs you pay cost {1} more.',
    'Unlock costs your opponents pay cost {1} less.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('unlock costs you pay cost '),
      pattern(/\{([1-9]\d*)\}/),
      literal(' less.'),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youSubject(UNLOCK_REDUCTION, pos),
        effects: [{ kind: 'unlockCostReduction', amount: Number(r.value[1][1]) }],
        span: { start: pos, end: r.pos },
        rule: UNLOCK_REDUCTION,
      },
      pos: r.pos,
    };
  },
});

const REPLACEMENT = 'static.cycling-cost-replacement';

/**
 * `static.cycling-cost-replacement`: "You may pay {1} rather than pay the cycling cost of the first card you cycle each turn.", "You may pay {0} rather than pay cycling costs." (CR 702.29a,
 * 118.9: an alternative cost; the player may pay the printed cost instead). The engine's `cyclingCostReplacement`; the "As long as ..." of the second card is the condition of the
 * statement. Not read: a colored or {X} cost, "more", another player, "cycling or typecycling" forms, the cost of a card cycled after the first, a second "rather than" clause.
 */
export const STATIC_CYCLING_COST_REPLACEMENT = defineRule<IrStatic>({
  id: REPLACEMENT,
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 702.29a (Cycling)',
    'CR 118.9 (Alternative Costs)',
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
  ],
  examples: [
    'You may pay {1} rather than pay the cycling cost of the first card you cycle each turn.',
    'You may pay {0} rather than pay cycling costs.',
    'You may pay {2} rather than pay cycling costs.',
  ],
  rejects: [
    'You may pay {1} rather than pay the cycling cost of the first card you cycle each turn',
    'You may pay {R} rather than pay cycling costs.',
    'You may pay {X} rather than pay cycling costs.',
    'You may pay {1}{R} rather than pay cycling costs.',
    'You may pay {1} rather than pay the cycling cost of the first card you cycle.',
    'You may pay {1} rather than pay the cycling cost of the second card you cycle each turn.',
    'You may pay {1} rather than pay the mana cost of the first card you cast each turn.',
    'You may pay {1} rather than pay cycling costs of cards.',
    'Your opponents may pay {1} rather than pay cycling costs.',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      literal('you may pay '),
      pattern(/\{(\d+)\}/),
      literal(' rather than pay '),
    )(ctx, pos);
    if (!head.ok) return head;
    const first = optional(
      pattern(/the cycling cost of the first card you cycle each turn\./iu),
      null,
    )(ctx, head.pos);
    if (!first.ok) return first;
    let end = first.pos;
    if (first.value === null) {
      const all = pattern(/cycling costs\./iu)(ctx, head.pos);
      if (!all.ok) return all;
      end = all.pos;
    }
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: youSubject(REPLACEMENT, pos),
        effects: [
          {
            kind: 'cyclingCostReplacement',
            cost: [head.value[1][1] ?? '0'],
            ...(first.value === null ? {} : { firstEachTurn: true as const }),
          },
        ],
        span: { start: pos, end },
        rule: REPLACEMENT,
      },
      pos: end,
    };
  },
});

export const CYCLING_COST_STATIC_RULES = [
  STATIC_CYCLING_ABILITY_COST_REDUCTION,
  STATIC_CYCLING_COST_REPLACEMENT,
  STATIC_NINJUTSU_ABILITY_COST_REDUCTION,
  STATIC_UNLOCK_COST_REDUCTION,
];
