/**
 * The Creative Energy deck (issue 114), Izzet Generatorium: "Activate only if you've paid or lost four or more {E} this turn." (CR 107.14: paying {E} removes an energy counter;
 * CR 602.5b: the restriction is read as the ability is activated). The energy the controller paid or lost this turn compared with a number: the engine's `amountIs` of
 * `energyPaidOrLostThisTurn`.
 */
import { pattern, satisfy, sequence } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.energy-paid-or-lost-at-least`: "you've paid or lost four or more {E} this turn" (CR 107.14). Not read: "exactly" or "or fewer", only "paid" or only "lost", another
 * player, another span, a count of zero, "{E}{E}".
 */
export const CONDITION_ENERGY_PAID_OR_LOST_AT_LEAST = defineRule<IrCondition>({
  id: 'condition.energy-paid-or-lost-at-least',
  family: 'condition',
  leading: ["you've", 'you’ve'],
  cites: ['CR 107.14 (Numbers and Symbols)', 'CR 602.5b (Activating Activated Abilities)'],
  examples: [
    "you've paid or lost four or more {E} this turn",
    'you’ve paid or lost 3 or more {E} this turn',
  ],
  rejects: [
    "you've paid or lost four {E} this turn",
    "you've paid or lost four or fewer {E} this turn",
    "you've paid four or more {E} this turn",
    "you've lost four or more {E} this turn",
    "you've paid or lost four or more {E}",
    "you've paid or lost zero or more {E} this turn",
    "you've paid or lost four or more {E}{E} this turn",
    'an opponent has paid or lost four or more {E} this turn',
    "you've paid or lost four or more {E} this game",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/you['’]ve paid or lost /iu),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(new RegExp(` or more \\{E\\} this turn${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'amountIs',
          amount: { kind: 'energyPaidOrLostThisTurn', span },
          compare: { cmp: 'atLeast', value: r.value[1].value },
        },
        span,
        rule: 'condition.energy-paid-or-lost-at-least',
      },
      pos: r.pos,
    };
  },
});

export const ENERGY_PAID_CONDITION_RULES = [CONDITION_ENERGY_PAID_OR_LOST_AT_LEAST];
