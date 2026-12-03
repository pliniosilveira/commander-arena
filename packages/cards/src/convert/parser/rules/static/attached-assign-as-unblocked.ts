/**
 * Static ability rule: "Enchanted creature's controller may have it assign its combat damage as though it weren't blocked." (Indomitable Might; CR 510.1b, 510.1c, 303.4b), the engine's
 * `mayAssignDamageAsUnblocked` restriction of the permanent an Aura is attached to.
 */
import { pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { staticOf } from './angels-words';

/**
 * `static.attached-assign-as-unblocked`: "Enchanted creature's controller may have it assign its combat damage as though it weren't blocked." (CR 510.1b, 510.1c: a blocked
 * creature assigns its combat damage to its blockers; this lets its controller have it assign all of it to what it attacks instead, as it deals damage; CR 303.4b: the creature is the
 * one the Aura is attached to). The subject is the words `noun.attached-permanent` reads, with the possessive. Not read: "Equipped creature's controller" (an Equipment's word is
 * "equipped" and the engine reads the same), "enchanted creature's owner", "you may have enchanted creature assign", a missing period, a duration, other words after it.
 */
export const STATIC_ATTACHED_ASSIGN_AS_UNBLOCKED = defineRule<IrStatic>({
  id: 'static.attached-assign-as-unblocked',
  family: 'static',
  leading: ['enchanted', 'equipped'],
  cites: [
    'CR 510.1b (Combat Damage Step)',
    'CR 510.1c (Combat Damage Step)',
    'CR 303.4b (Auras)',
  ],
  examples: [
    "Enchanted creature's controller may have it assign its combat damage as though it weren't blocked.",
    'Enchanted creature’s controller may have it assign its combat damage as though it weren’t blocked.',
    "Equipped creature's controller may have it assign its combat damage as though it weren't blocked.",
  ],
  rejects: [
    "Enchanted creature's controller may have it assign its combat damage as though it weren't blocked",
    "Enchanted creature's owner may have it assign its combat damage as though it weren't blocked.",
    "Enchanted creature's controller may have it assign its combat damage as though it weren't blocked until end of turn.",
    "Enchanted creature's controller may have it assign its combat damage as though it weren't blocked and has flying.",
    "Enchanted creature's controller has it assign its combat damage as though it weren't blocked.",
    "Enchanted creatures' controller may have it assign its combat damage as though it weren't blocked.",
    "Enchanted creature's controller may have that creature assign its combat damage as though it weren't blocked.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.attached-permanent'] })),
      pattern(
        /['’]s controller may have it assign its combat damage as though it weren['’]t blocked\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [noun] = r.value;
    return {
      ok: true,
      value: staticOf(
        'static.attached-assign-as-unblocked',
        noun,
        [{ kind: 'restriction', restriction: 'mayAssignDamageAsUnblocked' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const ATTACHED_ASSIGN_AS_UNBLOCKED_STATIC_RULES = [
  STATIC_ATTACHED_ASSIGN_AS_UNBLOCKED,
].map(quietly);
