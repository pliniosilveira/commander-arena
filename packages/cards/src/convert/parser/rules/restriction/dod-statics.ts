/**
 * Restriction rule of the statics and equipment group of the Dungeons of Death deck (issue 184): "Activate only during your upkeep." (Eternal Dragon).
 */
import { literal } from '../../combinators';
import type { IrRestriction } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `restriction.during-your-upkeep`: "Activate only during your upkeep." (CR 602.5b: a restriction on when the ability may be activated, read as it is activated; CR 503.1: the
 * upkeep step of the controller's turn, with priority). One node with the test "it's your upkeep" (the engine's `activateOnlyIf` of the condition `yourUpkeep`). Not read: another
 * player's upkeep, another step, a second restriction in the same sentence.
 */
export const RESTRICTION_DURING_YOUR_UPKEEP = defineRule<IrRestriction>({
  id: 'restriction.during-your-upkeep',
  family: 'restriction',
  leading: ['activate'],
  cites: ['CR 602.5b (Activating Activated Abilities)', 'CR 503.1 (Upkeep Step)'],
  examples: ['Activate only during your upkeep.', 'activate only during your upkeep.'],
  rejects: [
    'Activate only during your upkeep',
    'Activate only during an opponent’s upkeep.',
    'Activate only during each upkeep.',
    'Activate only during your upkeep and only once each turn.',
    'Activate only during your turn.',
  ],
  parse: (ctx, pos) => {
    const id = 'restriction.during-your-upkeep';
    const r = literal('activate only during your upkeep.')(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const restriction: IrRestriction = {
      kind: 'restriction',
      condition: { kind: 'condition', test: { kind: 'yourUpkeep' }, span, rule: id },
      span,
      rule: id,
    };
    return { ok: true, value: restriction, pos: r.pos };
  },
});

export const DOD_STATICS_RESTRICTION_RULES = [RESTRICTION_DURING_YOUR_UPKEEP];
