/**
 * Condition rule of the Blame Game deck (Hot Pursuit): how many players have lost the game (CR 104.3).
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, spanned } from '../registry';

/**
 * `condition.players-have-lost`: "two or more players have lost the game" (CR 104.3, 800.4a, 603.4: a player who has lost the game is out of it and stays counted). At least that many
 * players, whoever they are (the controller included), have lost. The engine's `playersLostAtLeast`. Not read: "a player has lost the game", "two players have lost" (no "or more"),
 * "opponents", "this turn", "lost life", "two or fewer", "have won".
 */
export const CONDITION_PLAYERS_HAVE_LOST = defineRule<IrCondition>({
  id: 'condition.players-have-lost',
  family: 'condition',
  leading: [],
  cites: [
    'CR 104.3 (Ending the Game)',
    'CR 800.4a (General)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    'two or more players have lost the game',
    'three or more players have lost the game',
    '2 or more players have lost the game',
  ],
  rejects: [
    'a player has lost the game',
    'two players have lost the game',
    'two or more opponents have lost the game',
    'two or more players have lost the game this turn',
    'two or fewer players have lost the game',
    'two or more players have won the game',
    'two or more players have lost',
    'zero or more players have lost the game',
    'two or more players have lost the game.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(satisfy(quantity, (n) => n >= 1)),
      literal(' or more players have lost the game'),
      pattern(/(?![\p{L}\p{N}'’.])/u),
    )(ctx, pos);
    if (!r.ok) return r;
    const count = r.value[0];
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'playersLostAtLeast',
          atLeast: { kind: 'number', value: count.value, span: count.span },
        },
        span: { start: pos, end: r.pos },
        rule: 'condition.players-have-lost',
      },
      pos: r.pos,
    };
  },
});

export const SUSPECT_CONDITION_RULES = [CONDITION_PLAYERS_HAVE_LOST];
