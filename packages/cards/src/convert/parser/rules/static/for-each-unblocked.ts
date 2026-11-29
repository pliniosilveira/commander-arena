/**
 * Static ability rule: "For each creature you control with no abilities, you may have that creature assign its combat damage as though it weren't blocked." (Ruxa, Patient Professor;
 * CR 510.1b, 510.1c, 113.12), the engine's `mayAssignDamageAsUnblocked` restriction of the group.
 */
import { literal, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { staticOf } from './angels-words';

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

export const FOR_EACH_UNBLOCKED_STATIC_RULES = [STATIC_FOR_EACH_ASSIGN_AS_UNBLOCKED].map(quietly);
