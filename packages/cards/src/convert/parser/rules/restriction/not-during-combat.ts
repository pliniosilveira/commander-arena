/**
 * Restriction rule of the Evasive Maneuvers deck (issue 218): "You can't activate this ability during combat." (Djinn of Infinite Deceits).
 */
import { literal } from '../../combinators';
import type { IrCondition, IrRestriction } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `restriction.not-during-combat`: "you can't activate this ability during combat." (CR 602.5b, 506.1): the ability may be activated at any time with priority except
 * during a combat phase, of any turn. One node with the test "not: it's a combat phase" (the engine's `activateOnlyIf` of `not` `yourCombatPhase` with `anyTurn`). Not
 * read: another step or phase, "your turn", a second restriction in the same sentence.
 */
export const RESTRICTION_NOT_DURING_COMBAT = defineRule<IrRestriction>({
  id: 'restriction.not-during-combat',
  family: 'restriction',
  leading: ['you'],
  cites: ['CR 602.5b (Activating Activated Abilities)', 'CR 506.1 (Combat Phase)'],
  examples: [
    "You can't activate this ability during combat.",
    "you can't activate this ability during combat.",
  ],
  rejects: [
    "You can't activate this ability during combat",
    "You can't activate this ability during your turn.",
    "You can't activate this ability during combat on your turn.",
    "You can't activate abilities during combat.",
    'Activate only during combat.',
  ],
  parse: (ctx, pos) => {
    const id = 'restriction.not-during-combat';
    const r = literal("you can't activate this ability during combat.")(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const combat: IrCondition = {
      kind: 'condition',
      test: { kind: 'yourCombatPhase', anyTurn: true },
      span,
      rule: id,
    };
    const restriction: IrRestriction = {
      kind: 'restriction',
      condition: { kind: 'condition', test: { kind: 'not', term: combat }, span, rule: id },
      span,
      rule: id,
    };
    return { ok: true, value: restriction, pos: r.pos };
  },
});

export const NOT_DURING_COMBAT_RESTRICTION_RULES = [RESTRICTION_NOT_DURING_COMBAT];
