/**
 * Restriction rule: "X can't be 0." after the effect of an activated ability whose cost has an {X} (Lair of the Hydra).
 */
import { pattern } from '../../combinators';
import type { IrRestriction } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `restriction.x-not-zero`: "X can't be 0." (CR 107.3a, 602.2b: the X of an activated ability is announced as it is activated; here it must be at least 1). The engine's `xNotZero` flag of
 * the activated ability, which makes the ability available only when its cost can be paid with X = 1. Not read: another number, "X can't be 1", a missing full stop, a second condition in the
 * sentence. The ability's cost must have an {X} (the lowering checks it).
 */
export const RESTRICTION_X_NOT_ZERO = defineRule<IrRestriction>({
  id: 'restriction.x-not-zero',
  family: 'restriction',
  leading: ['x'],
  cites: ['CR 107.3a (X)', 'CR 602.2b (Activating Activated Abilities)'],
  examples: ["X can't be 0.", 'X can’t be 0.', "x can't be 0."],
  rejects: [
    "X can't be 0",
    "X can't be 1.",
    "X can't be 0 or 1.",
    "X can't be 0. Activate only as a sorcery.",
    'Y can’t be 0.',
    'X can be 0.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/x can['’]t be 0\./iu)(ctx, pos);
    if (!r.ok) return r;
    const restriction: IrRestriction = {
      kind: 'restriction',
      xNotZero: true,
      span: { start: pos, end: r.pos },
      rule: 'restriction.x-not-zero',
    };
    return { ok: true, value: restriction, pos: r.pos };
  },
});

export const X_NOT_ZERO_RESTRICTION_RULES = [RESTRICTION_X_NOT_ZERO];
