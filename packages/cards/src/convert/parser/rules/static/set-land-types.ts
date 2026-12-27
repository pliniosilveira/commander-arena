/**
 * `static.nonbasic-lands-are`: "Nonbasic lands are Mountains." (Blood Moon; CR 305.7, 205.4, 613.1d): every land without the supertype basic has the basic land type instead of its land types,
 * loses the abilities of its rules text and has the mana ability of the type. Its card types and supertypes stay.
 */
import { pattern } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { staticOf } from './angels-words';

const ID = 'static.nonbasic-lands-are';
const TYPE_OF: Readonly<Record<string, string>> = {
  Plains: 'Plains',
  Islands: 'Island',
  Swamps: 'Swamp',
  Mountains: 'Mountain',
  Forests: 'Forest',
};

/** Not read: another group of lands, "in addition to their other types", two types, a nonbasic land type, "is" or "become". */
export const STATIC_NONBASIC_LANDS_ARE = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['nonbasic'],
  cites: [
    'CR 305.7 (Lands)',
    'CR 205.4a (Supertypes)',
    'CR 613.1d (Interaction of Continuous Effects)',
  ],
  examples: ['Nonbasic lands are Mountains.', 'Nonbasic lands are Islands.'],
  rejects: [
    'Nonbasic lands are Mountains',
    'Nonbasic lands are Mountains in addition to their other types.',
    'Nonbasic lands you control are Mountains.',
    'Nonbasic lands are Deserts.',
    'Nonbasic lands are Mountains and Forests.',
    'Lands are Mountains.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/Nonbasic lands are (Plains|Islands|Swamps|Mountains|Forests)\./u)(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'Nonbasic lands', types: ['land'], notSupertypes: ['basic'] },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: staticOf(
        ID,
        subject,
        [{ kind: 'replaceTypes', cardTypes: [], subtypes: [TYPE_OF[r.value[1] ?? ''] ?? ''] }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const SET_LAND_TYPES_STATIC_RULES = [STATIC_NONBASIC_LANDS_ARE].map(quietly);
