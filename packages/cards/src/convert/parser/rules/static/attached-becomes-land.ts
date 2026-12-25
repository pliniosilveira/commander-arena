/**
 * `static.attached-becomes-land`: "Enchanted permanent is a colorless Forest land." (Song of the Dryads; CR 613.1d, 613.1e, 205.1a, 305.6, 305.7): the permanent an Aura is
 * attached to has the card type land and the basic land type instead of its card types and subtypes (it keeps its supertypes and its name), and is colorless. As a basic land
 * type is set (CR 305.7) it loses the abilities of its rules text and has the mana ability of the type; abilities other effects give it stay. Not read: another color word,
 * "in addition to its other types", a nonbasic land type, two types, a subject that is not the attached permanent.
 */
import { pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';

const ID = 'static.attached-becomes-land';

export const STATIC_ATTACHED_BECOMES_LAND = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['enchanted'],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 613.1e (Interaction of Continuous Effects)',
    'CR 205.1a (Type Line)',
    'CR 305.6 (Lands)',
    'CR 305.7 (Lands)',
  ],
  examples: [
    'Enchanted permanent is a colorless Forest land.',
    'Enchanted creature is a colorless Island land.',
  ],
  rejects: [
    'Enchanted permanent is a colorless Forest land',
    'Enchanted permanent is a Forest land.',
    'Enchanted permanent is a green Forest land.',
    'Enchanted permanent is a colorless land.',
    'Enchanted permanent is a colorless Desert land.',
    'Enchanted permanent is a colorless Forest and Island land.',
    'Enchanted permanent is a colorless Forest land in addition to its other types.',
    'Enchanted permanent is a colorless Forest creature.',
    '~ is a colorless Forest land.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrNoun>('noun', { only: ['noun.attached-permanent'] }),
      pattern(/ is a colorless (Plains|Island|Swamp|Mountain|Forest) land\./u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [subject, type] = r.value;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          { kind: 'replaceTypes', cardTypes: ['land'], subtypes: [type[1] ?? ''] },
          { kind: 'setColors', colors: [] },
        ],
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});
