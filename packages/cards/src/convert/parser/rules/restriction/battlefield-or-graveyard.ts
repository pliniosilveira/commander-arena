/**
 * Restriction rule: "Activate only if ~ is on the battlefield or in your graveyard." (Skyblade's Boon, issue 1166). The other restrictions are in `index.ts`.
 */
import { literal } from '../../combinators';
import type { IrRestriction } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `restriction.battlefield-or-graveyard`: "Activate only if ~ is on the battlefield or in your graveyard." (CR 113.6b: an ability functions only from the zones its text names;
 * CR 602.2: the owner of a card in a graveyard activates its ability). Not a test of the game but the zones the ability works from: the engine's `alsoFunctionsInGraveyard`
 * on an ability of the battlefield. Not read: another pair of zones, one zone alone, a missing full stop, a second restriction in the same sentence.
 */
export const RESTRICTION_BATTLEFIELD_OR_GRAVEYARD = defineRule<IrRestriction>({
  id: 'restriction.battlefield-or-graveyard',
  family: 'restriction',
  leading: ['activate'],
  cites: ['CR 113.6b (Abilities)', 'CR 602.2 (Activating Activated Abilities)'],
  examples: [
    'Activate only if ~ is on the battlefield or in your graveyard.',
    'activate only if ~ is on the battlefield or in your graveyard.',
  ],
  rejects: [
    'Activate only if ~ is on the battlefield or in your graveyard',
    'Activate only if ~ is in your graveyard or on the battlefield.',
    'Activate only if ~ is on the battlefield or in your hand.',
    'Activate only if ~ is on the battlefield or in a graveyard.',
    'Activate only if ~ is on the battlefield or in your graveyard and only as a sorcery.',
  ],
  parse: (ctx, pos) => {
    const r = literal('activate only if ~ is on the battlefield or in your graveyard.')(ctx, pos);
    if (!r.ok) return r;
    const restriction: IrRestriction = {
      kind: 'restriction',
      alsoInGraveyard: true,
      span: { start: pos, end: r.pos },
      rule: 'restriction.battlefield-or-graveyard',
    };
    return { ok: true, value: restriction, pos: r.pos };
  },
});

export const BATTLEFIELD_OR_GRAVEYARD_RESTRICTION_RULES = [RESTRICTION_BATTLEFIELD_OR_GRAVEYARD];
