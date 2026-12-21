/**
 * `replacement.life-loss-double`: "If an opponent would lose life during your turn, they lose twice that much life instead." (Bloodletter of Aclazotz; CR 614.1a, 614.5, 119.3,
 * 120.3a): every loss of life of each opponent of the controller of the permanent, during that controller's turn (damage to the player, a life-loss effect), is twice as much; each such
 * effect applies once to one event, so two of them make four times as much. The engine's `lifeLossDouble`. Not read: another player ("a player", "you"), another time or none, another
 * number ("three times", "plus one"), a gain of life, a missing period or "instead".
 */
import { literal } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

export const REPLACEMENT_LIFE_LOSS_DOUBLE = defineRule<IrAbility>({
  id: 'replacement.life-loss-double',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.5 (Replacement Effects)',
    'CR 119.3 (Life)',
    'CR 120.3a (Damage)',
  ],
  examples: [
    'If an opponent would lose life during your turn, they lose twice that much life instead.',
  ],
  rejects: [
    'If an opponent would lose life during your turn, they lose twice that much life instead',
    'If an opponent would lose life during your turn, they lose twice that much life.',
    'If a player would lose life during your turn, they lose twice that much life instead.',
    'If you would lose life during your turn, you lose twice that much life instead.',
    'If an opponent would lose life, they lose twice that much life instead.',
    "If an opponent would lose life during an opponent's turn, they lose twice that much life instead.",
    'If an opponent would lose life during your turn, they lose three times that much life instead.',
    'If an opponent would lose life during your turn, they lose that much life plus 1 instead.',
    'If an opponent would gain life during your turn, they gain twice that much life instead.',
    'If an opponent would lose life during your turn, they lose twice that much life instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.life-loss-double';
    const text = literal(
      'if an opponent would lose life during your turn, they lose twice that much life instead.',
    )(ctx, pos);
    if (!text.ok) return text;
    const span = { start: pos, end: text.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'lifeLossDouble',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: text.pos };
  },
});

export const LIFE_LOSS_DOUBLE_REPLACEMENT_RULES = [REPLACEMENT_LIFE_LOSS_DOUBLE].map(quietly);
