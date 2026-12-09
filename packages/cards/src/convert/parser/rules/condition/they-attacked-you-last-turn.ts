/**
 * `condition.that-player-attacked-you-last-turn`: "that player attacked you during their last turn" (O-Kagachi, Vengeful Kami; CR 508.6, 603.4: the intervening "if" of a trigger about a
 * player, read as the ability triggers and as it resolves). "That player" is the player the event of the trigger is about (the lowering reads it only in a trigger about a player, and
 * refuses it anywhere else); "you" is the controller of the ability. An attack on a planeswalker or a battle is not an attack on a player (CR 508.6).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule, spanned } from '../registry';

export const CONDITION_THAT_PLAYER_ATTACKED_YOU_LAST_TURN = defineRule<IrCondition>({
  id: 'condition.that-player-attacked-you-last-turn',
  family: 'condition',
  leading: ['that'],
  cites: ['CR 508.6 (Declare Attackers Step)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'that player attacked you during their last turn',
    'that player didn’t attack you during their last turn',
    "that player didn't attack you during their last turn",
  ],
  rejects: [
    'that player attacked you during their last turn.',
    'that player attacked you this turn',
    'that player attacked you during their next turn',
    'that player attacked you during your last turn',
    'that player attacked you',
    'that player attacked an opponent during their last turn',
    'that creature attacked you during their last turn',
    'a player attacked you during their last turn',
    'that player attacks you during their last turn',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /that player (?:attacked|didn['’]t attack) you during their last turn(?![\p{L}\p{N}'’])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const negated = /didn['’]t/iu.test(r.value.value[0] ?? '');
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thatPlayerAttackedYouLastTurn', negated },
        span: r.value.span,
        rule: 'condition.that-player-attacked-you-last-turn',
      },
      pos: r.pos,
    };
  },
});

export const THAT_PLAYER_ATTACKED_YOU_LAST_TURN_CONDITION_RULES = [
  CONDITION_THAT_PLAYER_ATTACKED_YOU_LAST_TURN,
];
