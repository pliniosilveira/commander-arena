/**
 * Static statements of group C of the Grand Larceny deck (issue 119): "Plotting cards from your hand costs {2} less." (Doc Aurlock, Grizzled Genius; CR 702.170a, 118.7a) and "You may pay
 * {1}{B} rather than pay this spell's mana cost." (Baleful Mastery; CR 118.9).
 */
import { fail, literal, map, optional, pattern, quiet, sequence } from '../../combinators';
import type { IrCondition, IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';
import { LIFE_ALT_CONDITIONS } from './cost';

/**
 * `static.plot-cost-reduction`: "Plotting cards from your hand costs {2} less." (CR 702.170a: plotting is the special action of exiling a card with plot from the hand for its plot
 * cost; CR 118.7a: a reduction takes generic mana off a cost). A static ability of a permanent that reduces the plot cost of the cards its controller plots: the engine's
 * `plotCostReduction`. Whole numbers of generic mana only. Not read: colored mana, "{X}", "{0}", "more", "to cast", a count after it, cards plotted from another zone or by another player.
 */
export const STATIC_PLOT_COST_REDUCTION = defineRule<IrStatic>({
  id: 'static.plot-cost-reduction',
  family: 'static',
  leading: ['plotting'],
  cites: ['CR 702.170a (Plot)', 'CR 118.7a (Costs)'],
  examples: [
    'Plotting cards from your hand costs {2} less.',
    'Plotting cards from your hand costs {1} less.',
  ],
  rejects: [
    'Plotting cards from your hand costs {2} less',
    'Plotting cards from your hand costs {X} less.',
    'Plotting cards from your hand costs {R} less.',
    'Plotting cards from your hand costs {0} less.',
    'Plotting cards from your hand costs {1}{R} less.',
    'Plotting cards from your hand costs {2} more.',
    'Plotting cards from your hand costs {2} less to cast.',
    'Plotting cards from your hand costs {2} less for each artifact you control.',
    'Plotting cards from your graveyard costs {2} less.',
    'Plotting cards costs {2} less.',
    'Plotting cards from an opponent’s hand costs {2} less.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.plot-cost-reduction';
    const r = sequence(
      literal('plotting cards from your hand costs '),
      pattern(/\{([1-9]\d*)\}/),
      literal(' less'),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'plotCostReduction', amount: Number(r.value[1][1]) }],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * The conditions of "If <condition>, you may pay {U} rather than pay ~'s mana cost": what the caster controls (as for the life alternative cost) and, for the Traps, that one opponent had
 * creatures enter this turn (Whiplash Trap) or that an opponent's spell or ability destroyed a permanent of the caster this turn (Cobra Trap). All are read for the caster as the spell is cast (CR 601.2b).
 */
const MANA_ALT_CONDITIONS = [
  ...LIFE_ALT_CONDITIONS,
  'condition.opponent-had-entered',
  'condition.destroyed-by-opponent',
  // Blasphemous Edict (CR 601.2b): "if there are thirteen or more creatures on the battlefield", whoever controls them.
  'condition.amount-count-battlefield',
  // Nemesis Trap (CR 506.4, 601.2b): "If a white creature is attacking".
  'condition.color-creature-attacking',
  // Mindbreak Trap (CR 601.2b, 601.2i): "If an opponent cast three or more spells this turn".
  'condition.opponent-cast-spell-this-turn',
] as const;

/**
 * `static.pay-mana-alt-cost`: "You may pay {1}{B} rather than pay ~'s mana cost." (Baleful Mastery; CR 118.9: an alternative cost, chosen as the spell is cast, CR 601.2b, and
 * paid with the other costs, CR 601.2f), also behind a condition: "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} rather than pay
 * ~'s mana cost." (Whiplash Trap; the condition is read as the spell is cast, and the alternative cost stays optional, CR 118.9a). The engine's alternative cost `payMana`. Plain mana only:
 * generic numbers and the five colors and {C}. The condition may also come after the cost (Blasphemous Edict: "if there are thirteen or more creatures on the battlefield"). Not read: {X},
 * hybrid or Phyrexian mana, a cost with life or another part ("pay {B} and 4 life"), "instead of paying", two conditions, one the engine does not read at that time, "its mana cost", a number the text does not give.
 */
export const STATIC_PAY_MANA_ALT_COST = defineRule<IrStatic>({
  id: 'static.pay-mana-alt-cost',
  family: 'static',
  leading: ['if', 'you'],
  cites: [
    'CR 118.9 (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 102.2 (Players)',
  ],
  examples: [
    "You may pay {1}{B} rather than pay ~'s mana cost.",
    "You may pay {U} rather than pay ~'s mana cost.",
    "You may pay {2}{W}{W} rather than pay ~'s mana cost.",
    "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} rather than pay ~'s mana cost.",
    "If an opponent had three or more nonland permanents enter the battlefield under their control this turn, you may pay {1}{U} rather than pay ~'s mana cost.",
    "If you control a Swamp, you may pay {B} rather than pay ~'s mana cost.",
    // Blasphemous Edict (CR 601.2b): the condition after the cost.
    "You may pay {B} rather than pay ~'s mana cost if there are thirteen or more creatures on the battlefield.",
    "You may pay {U} rather than pay ~'s mana cost if an opponent had two or more creatures enter the battlefield under their control this turn.",
    "If a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled, you may pay {G} rather than pay ~'s mana cost.",
    // Mindbreak Trap: a cost of no mana.
    "If an opponent cast three or more spells this turn, you may pay {0} rather than pay ~'s mana cost.",
    "If a white creature is attacking, you may pay {B}{B} rather than pay ~'s mana cost.",
    "You may pay {0} rather than pay ~'s mana cost.",
  ],
  rejects: [
    "You may pay {1}{B} rather than pay ~'s mana cost",
    "You may pay {X}{B} rather than pay ~'s mana cost.",
    "You may pay {B/G} rather than pay ~'s mana cost.",
    "You may pay {B} and 4 life rather than pay ~'s mana cost.",
    "You may pay {1}{B} instead of paying ~'s mana cost.",
    'You may pay {1}{B} rather than pay its mana cost.',
    "You may pay 4 life rather than pay ~'s mana cost.",
    "You may pay {1}{B} rather than pay ~'s mana cost and draw a card.",
    "You may pay {1}{B}rather than pay ~'s mana cost.",
    "You may pay {0}{B} rather than pay ~'s mana cost.",
    "You may pay 1B rather than pay ~'s mana cost.",
    "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} rather than pay ~'s mana cost",
    'If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} rather than pay its mana cost.',
    "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} instead of paying ~'s mana cost.",
    "If an opponent had two or more creatures enter the battlefield under their control this turn, pay {U} rather than pay ~'s mana cost.",
    "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {X} rather than pay ~'s mana cost.",
    "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} and 2 life rather than pay ~'s mana cost.",
    "If an opponent had a creature enter the battlefield under their control this turn, you may pay {U} rather than pay ~'s mana cost.",
    "You may pay {U} rather than pay ~'s mana cost if an opponent had a creature enter the battlefield under their control this turn.",
    "If you control a Swamp, you may pay {B} rather than pay ~'s mana cost if there are thirteen or more creatures on the battlefield.",
    "You may pay {B} rather than pay ~'s mana cost if there are thirteen or more creatures on the battlefield",
    "If an opponent controls a Swamp, you may pay {B} rather than pay ~'s mana cost.",
    "If you control a Swamp, you may pay {B} rather than pay ~'s mana cost",
  ],
  parse: (ctx, pos) => {
    const id = 'static.pay-mana-alt-cost';
    const lead = optional(
      quiet(
        map(
          sequence(
            literal('if '),
            family<IrCondition>('condition', { only: MANA_ALT_CONDITIONS }),
            literal(', '),
          ),
          ([, condition]) => condition,
        ),
      ),
      null,
    )(ctx, pos);
    if (!lead.ok) return lead;
    const r = sequence(
      literal('you may pay '),
      // Mindbreak Trap (CR 118.9, 118.5): "{0}", a cost of no mana, which may be paid.
      pattern(/(?:\{0\}|(?:\{(?:[1-9]\d*|[WUBRGC])\})+)(?= rather than pay )/u),
      literal(" rather than pay ~'s mana cost"),
      // Blasphemous Edict: the condition after the cost ("... rather than pay this spell's mana cost if there are thirteen or more creatures on the battlefield."), read as the one before it.
      optional(
        quiet(
          map(
            sequence(
              literal(' if '),
              family<IrCondition>('condition', { only: MANA_ALT_CONDITIONS }),
            ),
            ([, condition]) => condition,
          ),
        ),
        null,
      ),
      literal('.'),
    )(ctx, lead.pos);
    if (!r.ok) return r;
    // One condition at most: before the cost or after it.
    if (lead.value !== null && r.value[3] !== null) return fail(ctx, pos);
    const condition = lead.value ?? r.value[3];
    const symbols = [...r.value[1][0].matchAll(/\{([^}]+)\}/gu)].map((m) => m[1] ?? '');
    const selfAt = ctx.text.indexOf('~', lead.pos);
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: selfAt, end: selfAt + 1 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'manaAlternative',
            cost: symbols,
            ...(condition === null ? {} : { condition }),
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const GRAND_LARCENY_C_STATIC_RULES = [STATIC_PLOT_COST_REDUCTION, STATIC_PAY_MANA_ALT_COST];
