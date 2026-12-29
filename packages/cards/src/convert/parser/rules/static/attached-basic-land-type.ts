/**
 * `static.attached-basic-land-type`: "Enchanted land is a Swamp." (Evil Presence), "Enchanted land is an Island." (Spreading Seas), "Enchanted land is a Mountain, Forest, and Plains."
 * (Lush Growth; CR 305.6, 305.7, 613.1d): the land an Aura is attached to has the basic land types named instead of its land types, which sets it to lose the abilities of its rules
 * text and to have the mana ability of each type (CR 305.7); its other card types, supertypes and its colors stay. Not read: a subject that is not "enchanted land", a nonbasic land
 * type, a color word, "in addition to its other types", a type said twice, a missing full stop.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';

const ID = 'static.attached-basic-land-type';
const TYPE = '(?:Plains|Island|Swamp|Mountain|Forest)';

export const STATIC_ATTACHED_BASIC_LAND_TYPE = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['enchanted'],
  cites: [
    'CR 305.6 (Lands)',
    'CR 305.7 (Lands)',
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 303.4b (Enchantments)',
  ],
  examples: [
    'Enchanted land is a Swamp.',
    'Enchanted land is an Island.',
    'Enchanted land is a Mountain, Forest, and Plains.',
    'Enchanted land is a Forest and Plains.',
  ],
  rejects: [
    'Enchanted land is a Swamp',
    'Enchanted land is a swamp.',
    'Enchanted land is a Desert.',
    'Enchanted land is a Swamp and Swamp.',
    'Enchanted land is a Swamp in addition to its other types.',
    'Enchanted land is a black Swamp.',
    'Enchanted creature is a Swamp.',
    'Enchanted permanent is a Swamp.',
    '~ is a Swamp.',
    'Enchanted land is a Swamp, Forest and Plains.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.attached-permanent'] }),
      pattern(new RegExp(` is an? (${TYPE}(?:, ${TYPE}, and ${TYPE}| and ${TYPE})?)\\.`, 'u')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, m] = r.value;
    const subtypes = (m[1] ?? '').split(/, and |, | and /);
    if (
      subject.det !== 'enchanted' ||
      subject.filter.types?.length !== 1 ||
      subject.filter.types[0] !== 'land' ||
      new Set(subtypes).size !== subtypes.length
    ) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'replaceTypes', cardTypes: [], subtypes }],
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});
