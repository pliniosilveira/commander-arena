/**
 * Replacement rules of the Creative Energy deck (issue 114): "If you would get one or more {E}, you get twice that many {E} instead." (Aether Refinery) and "If you would get one
 * or more {E}, you get that many plus one {E} instead." (Izzet Generatorium). CR 107.14, 122.1, 614.1a: a replacement effect of the permanent that changes how many energy
 * counters its controller gets; CR 616.1: the player orders it with the others.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

const HEAD = 'if you would get one or more {e}, you get ';

/**
 * `replacement.energy-gain-double`: "If you would get one or more {E}, you get twice that many {E} instead." (CR 614.1a, 614.5: each applies once, so two quadruple). Not
 * read: another player, "three times", a missing "instead", more after the sentence.
 */
export const REPLACEMENT_ENERGY_GAIN_DOUBLE = defineRule<IrAbility>({
  id: 'replacement.energy-gain-double',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 107.14 (Numbers and Symbols)',
    'CR 122.1 (Counters)',
    'CR 614.1a (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: ['If you would get one or more {E}, you get twice that many {E} instead.'],
  rejects: [
    'If you would get one or more {E}, you get twice that many {E} instead',
    'If you would get one or more {E}, you get twice that many {E}.',
    'If you would get one or more {E}, you get three times that many {E} instead.',
    'If an opponent would get one or more {E}, they get twice that many {E} instead.',
    'If you would get one or more {E}, you get twice that many {E} instead. Draw a card.',
    'If you would get {E}, you get twice that many {E} instead.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.energy-gain-double';
    const r = literal(`${HEAD}twice that many {e} instead.`)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'energyGainDouble',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.energy-gain-bonus`: "If you would get one or more {E}, you get that many plus one {E} instead." (CR 614.1a: every getting of energy of the controller is more by that
 * number). The number is one or more. Not read: another player, "plus X", "minus", a missing "instead", more after the sentence.
 */
export const REPLACEMENT_ENERGY_GAIN_BONUS = defineRule<IrAbility>({
  id: 'replacement.energy-gain-bonus',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 107.14 (Numbers and Symbols)',
    'CR 122.1 (Counters)',
    'CR 614.1a (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If you would get one or more {E}, you get that many plus one {E} instead.',
    'If you would get one or more {E}, you get that many plus two {E} instead.',
  ],
  rejects: [
    'If you would get one or more {E}, you get that many plus one {E} instead',
    'If you would get one or more {E}, you get that many plus X {E} instead.',
    'If you would get one or more {E}, you get that many plus zero {E} instead.',
    'If you would get one or more {E}, you get that many minus one {E} instead.',
    'If an opponent would get one or more {E}, they get that many plus one {E} instead.',
    'If you would get one or more {E}, you get that many plus one {E}.',
    'If you would get one or more {E}, you get that many plus one {E} instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.energy-gain-bonus';
    const r = sequence(
      literal(`${HEAD}that many plus `),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(/ \{E\} instead\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, amount] = r.value;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'energyGainBonus',
      args: { amount: { kind: 'number', value: amount.value, span: amount.span } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const ENERGY_GAIN_REPLACEMENT_RULES = [
  REPLACEMENT_ENERGY_GAIN_DOUBLE,
  REPLACEMENT_ENERGY_GAIN_BONUS,
].map(quietly);
