/**
 * Conditions about the monarch (The Spear of Bashenga, M'Baku, Jabari Chieftain; CR 725.1, 508.1b, 603.2, 603.4): the player an attack was declared at is the monarch.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

/**
 * `condition.attacked-player-is-monarch`: "that player is the monarch" (M'Baku, Jabari Chieftain; CR 725.1, 508.1b, 603.4): the player the creature of an `attacks` trigger at one of
 * the controller's opponents was declared as attacking is the monarch, read as the attack is declared and again as the ability resolves (the engine's
 * `attackedPlayerHasDesignation`). The lowering reads it only as the intervening "if" of that trigger. Not read: another player word ("that opponent", "they"), a negation, another
 * designation or more words.
 */
export const CONDITION_ATTACKED_PLAYER_IS_MONARCH = defineRule<IrCondition>({
  id: 'condition.attacked-player-is-monarch',
  family: 'condition',
  leading: ['that'],
  cites: [
    'CR 725.1 (The Monarch)',
    'CR 508.1b (Declare Attackers Step)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: ['that player is the monarch'],
  rejects: [
    'that player is not the monarch',
    "that player isn't the monarch",
    'that opponent is the monarch',
    'that player is the monarch of the realm',
    'that player has the monarch',
    'that player is the monarch and',
    'those players are the monarch',
    'that player is the initiative',
  ],
  parse: (ctx, pos) => {
    const r = pattern(new RegExp(`that player is the monarch${BOUNDARY}(?! (?:and|or)\\b)`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'attackedIsMonarch' },
        span: { start: pos, end: r.pos },
        rule: 'condition.attacked-player-is-monarch',
      },
      pos: r.pos,
    };
  },
});

export const MONARCH_CONDITION_RULES = [CONDITION_ATTACKED_PLAYER_IS_MONARCH];
