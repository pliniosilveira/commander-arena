/**
 * Static ability rule: "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked." (Ruxa, Patient Professor;
 * CR 510.1b, 510.1c, 113.12), the engine's `mayAssignDamageAsUnblocked` restriction of the group; and the same permission for the permanent itself (Tornado Elemental).
 */
import { literal, type Parser, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { staticOf } from './angels-words';
import type { StaticUnit } from './grants';

/**
 * `static.for-each-assign-as-unblocked`: "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked." (CR 510.1b,
 * 510.1c: a blocked creature assigns its combat damage to its blockers; this lets its controller have it assign all of it to what it attacks instead, creature by creature, as it deals
 * damage). The group is "each creature" with the words `noun.each-permanent` reads. Not read: a creature that is not the one the group names ("that creature" is each of them), a
 * condition, a duration, other words after it.
 */
export const STATIC_FOR_EACH_ASSIGN_AS_UNBLOCKED = defineRule<IrStatic>({
  id: 'static.for-each-assign-as-unblocked',
  family: 'static',
  leading: ['for'],
  cites: [
    'CR 510.1b (Combat Damage Step)',
    'CR 510.1c (Combat Damage Step)',
    'CR 113.12 (Abilities)',
  ],
  examples: [
    "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked.",
    'For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren’t blocked.',
    "For each creature you control, you may have that creature assign its combat damage as though it weren't blocked.",
  ],
  rejects: [
    "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked",
    "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked until end of turn.",
    "For each creature you control with no abilities, that creature assigns its combat damage as though it weren't blocked.",
    "For each creature with no abilities, you may have it assign its combat damage as though it weren't blocked.",
    "For each creatures you control, you may have that creature assign its combat damage as though it weren't blocked.",
    "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked and has flying.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('For '),
      quiet(family<IrNoun>('noun', { only: ['noun.each-permanent'] })),
      pattern(
        /, you may have that creature assign its combat damage as though it weren['’]t blocked/iu,
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, noun] = r.value;
    return {
      ok: true,
      value: staticOf(
        'static.for-each-assign-as-unblocked',
        noun,
        [{ kind: 'restriction', restriction: 'mayAssignDamageAsUnblocked' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * "for each creature you control, you may have that creature assign its combat damage as though it weren't blocked" after a condition ("As long as ~ is attacking, ...", Siege
 * Behemoth): the same words as `static.for-each-assign-as-unblocked`, with the lower-case "for" and no period (`static.conditional-prefix` reads the period).
 */
export const FOR_EACH_ASSIGN_AS_UNBLOCKED_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = sequence(
    literal('for '),
    quiet(family<IrNoun>('noun', { only: ['noun.each-permanent'] })),
    pattern(
      /, you may have that creature assign its combat damage as though it weren['’]t blocked/iu,
    ),
  )(ctx, pos);
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      noun: r.value[1],
      effects: [{ kind: 'restriction', restriction: 'mayAssignDamageAsUnblocked' }],
    },
    pos: r.pos,
  };
};

/**
 * `static.may-assign-as-unblocked`: "You may have ~ assign its combat damage as though it weren't blocked." (Tornado Elemental; CR 510.1b, 510.1c: the choice of the creature's
 * controller, as its damage is assigned). The subject is the permanent itself. Not read: another subject, a missing period, a duration, "that creature", other words after it.
 */
export const STATIC_SELF_ASSIGN_AS_UNBLOCKED = defineRule<IrStatic>({
  id: 'static.may-assign-as-unblocked',
  family: 'static',
  leading: ['you'],
  cites: ['CR 510.1b (Combat Damage Step)', 'CR 510.1c (Combat Damage Step)'],
  examples: [
    "You may have ~ assign its combat damage as though it weren't blocked.",
    'You may have ~ assign its combat damage as though it weren’t blocked.',
  ],
  rejects: [
    "You may have ~ assign its combat damage as though it weren't blocked",
    "You may have target creature assign its combat damage as though it weren't blocked.",
    "You may have ~ assign its combat damage as though it weren't blocked until end of turn.",
    "You may have ~ assign its combat damage as though it weren't blocked and has flying.",
    "~ assigns its combat damage as though it weren't blocked.",
    "You may have ~ deal its combat damage as though it weren't blocked.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/you may have (?=~)/iu),
      pattern(/~(?= assign)/u),
      pattern(/ assign its combat damage as though it weren['’]t blocked\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 'you may have ~'.length },
      rule: 'static.may-assign-as-unblocked',
    };
    return {
      ok: true,
      value: staticOf(
        'static.may-assign-as-unblocked',
        noun,
        [{ kind: 'restriction', restriction: 'mayAssignDamageAsUnblocked' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const FOR_EACH_UNBLOCKED_STATIC_RULES = [
  STATIC_FOR_EACH_ASSIGN_AS_UNBLOCKED,
  STATIC_SELF_ASSIGN_AS_UNBLOCKED,
].map(quietly);
