/**
 * Restriction rule: "Activate only once." (Stalking Leonin). The other restrictions are `restriction.sorcery`, `restriction.if` and `restriction.once-each-turn`.
 */
import { literal } from '../../combinators';
import type { IrRestriction } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `restriction.once`: "Activate only once." (CR 602.5b: a restriction on how often the ability of this object may be activated; with no "each turn" it is once in the life of the
 * object, the same count CR 702.177a gives an exhaust ability). The engine's `exhaust` flag of the activated ability, an object's own count: a permanent that left and came back is a new
 * object (CR 400.7) and may activate it again. Not read: "each turn" ("Activate only once each turn."), another number ("Activate only twice."), a second restriction in the same
 * sentence ("and only as a sorcery"), a missing full stop.
 */
export const RESTRICTION_ONCE = defineRule<IrRestriction>({
  id: 'restriction.once',
  family: 'restriction',
  leading: ['activate'],
  cites: ['CR 602.5b (Activating Activated Abilities)', 'CR 702.177a (Exhaust)'],
  examples: ['Activate only once.', 'activate only once.'],
  rejects: [
    'Activate only once',
    'Activate only once each turn.',
    'Activate only twice.',
    'Activate only once and only as a sorcery.',
    'Activate only once, as a sorcery.',
    'Activate once.',
    'Activate only as a sorcery.',
  ],
  parse: (ctx, pos) => {
    const r = literal('activate only once.')(ctx, pos);
    if (!r.ok) return r;
    const restriction: IrRestriction = {
      kind: 'restriction',
      once: true,
      span: { start: pos, end: r.pos },
      rule: 'restriction.once',
    };
    return { ok: true, value: restriction, pos: r.pos };
  },
});

export const ONCE_RESTRICTION_RULES = [RESTRICTION_ONCE];
