/**
 * Noun rule of the Creative Energy deck (issue 114), group B: "each creature you control with power equal to the amount of {E} paid this way" (Localized Destruction; CR 107.3f,
 * 107.14, 208.1, 608.2c).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { permanentPhrase } from './phrases';

const ID = 'noun.each-with-power-energy-paid';

/**
 * `noun.each-with-power-energy-paid`: "each creature you control with power equal to the amount of {E} paid this way": every permanent the phrase names whose power, as the effect
 * resolves, is the number of energy counters paid to the "you may pay one or more {E}" before it. The engine's `powerX`, which in the follow-up of that offer is the number paid; the
 * lowering reads it only there. Not read: "all", a number, "mana value", "greater than", another kind of payment.
 */
export const NOUN_EACH_WITH_POWER_ENERGY_PAID = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 107.3f (Numbers and Symbols)',
    'CR 107.14 (Energy)',
    'CR 208.1 (Power/Toughness)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'each creature you control with power equal to the amount of {E} paid this way',
    'each creature with power equal to the amount of {E} paid this way',
  ],
  rejects: [
    'all creatures you control with power equal to the amount of {E} paid this way',
    'each creature you control with power equal to the amount of mana paid this way',
    'each creature you control with power greater than the amount of {E} paid this way',
    'each creature you control with mana value equal to the amount of {E} paid this way',
    'each creature you control with power equal to the amount of {E} paid',
    'each creature you control with power equal to 3',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('each '),
      permanentPhrase(false),
      pattern(/ with power equal to the amount of \{E\} paid this way(?![\p{L}\p{N}])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, filter] = r.value;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...filter, powerX: true, raw: ctx.text.slice(pos, r.pos) },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const CREATIVE_ENERGY_B_NOUN_RULES = [NOUN_EACH_WITH_POWER_ENERGY_PAID];
