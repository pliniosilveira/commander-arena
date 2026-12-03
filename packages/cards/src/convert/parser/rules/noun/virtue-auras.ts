/**
 * "Enchant creature with another Aura attached to it" (Daybreak Coronet, CR 303.4a, 702.5a): the creatures that have an Aura attached to them besides the Aura itself. The engine's
 * `ObjectFilter.enchantedByOther`, read where the Aura is cast and again as state-based actions check it (CR 704.5m). Only the object of an enchant ability reads it.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY } from './phrases';

export const NOUN_CREATURE_WITH_ANOTHER_AURA = defineRule<IrNoun>({
  id: 'noun.creature-with-another-aura',
  family: 'noun',
  leading: ['creature'],
  cites: ['CR 303.4a (Auras)', 'CR 702.5a (Enchant)'],
  examples: ['creature with another Aura attached to it'],
  rejects: [
    'creature with an Aura attached to it',
    'creature with another Aura',
    'creature with another Aura attached to you',
    'creature with another Auras attached to it',
    'creature with another Equipment attached to it',
    'creatures with another Aura attached to it',
    'land with another Aura attached to it',
    'creature with another Aura attached to it.',
    'creature with another Aura attached to it and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`creature with another Aura attached to it${BOUNDARY}(?! (?:and|or)${BOUNDARY})`, 'u'),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        types: ['creature'],
        enchantedByOther: true,
        raw: ctx.text.slice(pos, r.pos),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.creature-with-another-aura',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const VIRTUE_AURA_NOUN_RULES = [NOUN_CREATURE_WITH_ANOTHER_AURA];
