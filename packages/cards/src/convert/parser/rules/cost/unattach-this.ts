/**
 * Cost of Sunforger (Arm for Battle deck): "Unattach ~" (CR 701.3d, 118.3, 602.2b).
 */
import { map, pattern } from '../../combinators';
import type { IrCost } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `cost.unattach-this`: "Unattach ~" ("Unattach this Equipment" once the card's name for itself is `~`; CR 701.3d: an Aura, Equipment or Fortification becomes unattached from the
 * permanent it was attached to). The permanent with the ability becomes unattached as the ability is activated (CR 602.2b), so the cost can't be paid unless it is attached
 * (CR 118.3; ruling 2020-08-07 of Sunforger). The engine's `unattachThis`. Not read: another permanent ("Unattach target Equipment", "Unattach an Equipment you control"), "Unattach"
 * with no object, a second word after it.
 */
export const COST_UNATTACH_THIS = defineRule<IrCost>({
  id: 'cost.unattach-this',
  family: 'cost',
  leading: ['unattach'],
  cites: ['CR 701.3d (Attach)', 'CR 118.3 (Costs)', 'CR 602.2b (Activating Activated Abilities)'],
  examples: ['Unattach ~'],
  rejects: [
    'Unattach',
    'Unattach target Equipment',
    'Unattach an Equipment you control',
    'Unattach ~ from target creature',
    'Unattach all Equipment',
  ],
  parse: (ctx, pos) =>
    map(
      spanned(pattern(/unattach ~(?![\p{L}\p{N}~ ])/iu)),
      ({ span }): IrCost => ({ kind: 'unattachThis', span, rule: 'cost.unattach-this' }),
    )(ctx, pos),
});

export const UNATTACH_THIS_COST_RULES = [COST_UNATTACH_THIS];
