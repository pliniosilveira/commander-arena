/**
 * Amount of the players who have lost the game (Rampant Frogantua): "for each player who has lost the game". The engine's `playersLost` (CR 104.3, 800.4a, 613.4c, 611.3a).
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-player-lost`: "for each player who has lost the game" (CR 104.3, 800.4a, 611.3a): every player who has lost the game, the controller included, counted as the amount is
 * read (a static ability reads it continuously). Read only by a static ability's "gets +N/+N for each" (`static.pt-count`). Not read: "for each opponent who has lost the game", "for each
 * player who has won", "has lost life", "lost the game this turn", the plural "players".
 */
export const AMOUNT_FOR_EACH_PLAYER_LOST = defineRule<IrAmount>({
  id: 'amount.for-each-player-lost',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 104.3 (Ending the Game)',
    'CR 800.4a (Leaving the Game)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: ['for each player who has lost the game'],
  rejects: [
    'for each player who has lost',
    'for each opponent who has lost the game',
    'for each player who has lost life',
    'for each player who has lost the game this turn',
    'for each players who have lost the game',
    'for each player who has won the game',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each player who has lost the game(?![\p{L}\p{N}])(?! this turn)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'playersLost', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const PLAYERS_LOST_AMOUNT_RULES = [AMOUNT_FOR_EACH_PLAYER_LOST];
