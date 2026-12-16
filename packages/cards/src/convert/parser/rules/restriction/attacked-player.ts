/**
 * Restriction rule: "Only the player this creature is attacking may activate this ability and only during the declare attackers step." (Capricopian).
 */
import { literal, optional, sequence } from '../../combinators';
import type { IrRestriction } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `restriction.attacked-player-only`: "Only the player ~ is attacking may activate this ability[ and only during the declare attackers step]." (CR 602.2: the player who activates an
 * ability controls it; CR 506.3, 508.5: a creature attacks a player, a planeswalker or a battle). The engine's `activator` 'attackedPlayer' and, when said, the
 * `duringStep` condition of the declare attackers step as the activation test. Not read: another step, "only as a sorcery", a different subject than the creature itself, "may activate
 * abilities".
 */
export const RESTRICTION_ATTACKED_PLAYER_ONLY = defineRule<IrRestriction>({
  id: 'restriction.attacked-player-only',
  family: 'restriction',
  leading: ['only'],
  cites: [
    'CR 602.2 (Activating Activated Abilities)',
    'CR 506.3 (Combat Phase)',
    'CR 508.5 (Declare Attackers Step)',
  ],
  examples: [
    'Only the player ~ is attacking may activate this ability and only during the declare attackers step.',
    'Only the player ~ is attacking may activate this ability.',
  ],
  rejects: [
    'Only the player ~ is attacking may activate this ability and only during the declare attackers step',
    'Only the player ~ is attacking may activate this ability and only during the declare blockers step.',
    'Only the player ~ is attacking may activate this ability and only as a sorcery.',
    'Only the player ~ is attacking may activate abilities.',
    'Only the player you are attacking may activate this ability.',
    'Only your opponents may activate this ability.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('only the player ~ is attacking may activate this ability'),
      optional(literal(' and only during the declare attackers step'), null),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const restriction: IrRestriction = {
      kind: 'restriction',
      activator: 'attackedPlayer',
      ...(r.value[1] === null ? {} : { duringStep: 'declareAttackers' as const }),
      span: { start: pos, end: r.pos },
      rule: 'restriction.attacked-player-only',
    };
    return { ok: true, value: restriction, pos: r.pos };
  },
});

export const ATTACKED_PLAYER_RESTRICTION_RULES = [RESTRICTION_ATTACKED_PLAYER_ONLY];
