/**
 * Restriction rule of the Wakanda Forever deck (issue 85): "Activate only during your turn, before attackers are declared." (Loyal Retainers).
 */
import { literal } from '../../combinators';
import type { IrRestriction } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `restriction.during-your-turn-before-attackers`: "Activate only during your turn, before attackers are declared." (CR 602.5b: a restriction on when the ability may be activated, read as it
 * is activated; CR 508.1: the active player declares attackers as the declare attackers step begins). One node whose condition is the engine's `and` of it being the controller's turn and
 * `beforeAttackers`. Not read: another turn, a missing full stop, a second restriction in the same sentence, "before blockers are declared".
 */
export const RESTRICTION_DURING_YOUR_TURN_BEFORE_ATTACKERS = defineRule<IrRestriction>({
  id: 'restriction.during-your-turn-before-attackers',
  family: 'restriction',
  leading: ['activate'],
  cites: ['CR 602.5b (Activating Activated Abilities)', 'CR 508.1 (Declare Attackers Step)'],
  examples: [
    'Activate only during your turn, before attackers are declared.',
    'activate only during your turn, before attackers are declared.',
  ],
  rejects: [
    'Activate only during your turn, before attackers are declared',
    'Activate only during an opponent’s turn, before attackers are declared.',
    'Activate only during your turn, before blockers are declared.',
    'Activate only during your turn, before attackers are declared and only once each turn.',
    'Activate only during your turn.',
    'Activate only before attackers are declared.',
  ],
  parse: (ctx, pos) => {
    const id = 'restriction.during-your-turn-before-attackers';
    const r = literal('activate only during your turn, before attackers are declared.')(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const restriction: IrRestriction = {
      kind: 'restriction',
      condition: {
        kind: 'condition',
        test: {
          kind: 'and',
          terms: [
            { kind: 'condition', test: { kind: 'yourTurn' }, span, rule: id },
            { kind: 'condition', test: { kind: 'beforeAttackers' }, span, rule: id },
          ],
        },
        span,
        rule: id,
      },
      span,
      rule: id,
    };
    return { ok: true, value: restriction, pos: r.pos };
  },
});

export const BEFORE_ATTACKERS_RESTRICTION_RULES = [RESTRICTION_DURING_YOUR_TURN_BEFORE_ATTACKERS];
