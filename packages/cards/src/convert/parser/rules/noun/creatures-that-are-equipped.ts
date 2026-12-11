/**
 * "Creatures you control that are equipped" (Long-Lost Lances; CR 301.5, 301.5a, 611.3a): the creatures of the group that have an Equipment attached to them, the engine's
 * `ObjectFilter.equipped`, read as the group changes. The same filter as the prefix "equipped creatures you control", said after the group.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY, permanentPhrase } from './phrases';

export const NOUN_CREATURES_THAT_ARE_EQUIPPED = defineRule<IrNoun>({
  id: 'noun.creatures-that-are-equipped',
  family: 'noun',
  leading: [],
  cites: ['CR 301.5 (Equipment)', 'CR 611.3a (Continuous Effects)'],
  examples: [
    'creatures you control that are equipped',
    'creatures your opponents control that are equipped',
    'artifact creatures you control that are equipped',
  ],
  rejects: [
    'creatures you control that are equipped by',
    'creatures you control that are enchanted',
    'creatures you control',
    'creature you control that is equipped',
    'creatures you control that are equipped creatures',
    'lands you control that are equipped',
    'equipped creatures you control that are equipped',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      permanentPhrase(true, 'all'),
      pattern(new RegExp(` that are equipped${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [base] = r.value;
    // An Equipment is attached to a creature (CR 301.5): a group of anything else is no reading of this wording.
    if (base.equipped === true || base.types?.includes('creature') !== true) return fail(ctx, pos);
    const filter: IrFilter = { ...base, equipped: true, raw: ctx.text.slice(pos, r.pos) };
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.creatures-that-are-equipped',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const CREATURES_THAT_ARE_EQUIPPED_NOUN_RULES = [NOUN_CREATURES_THAT_ARE_EQUIPPED];
