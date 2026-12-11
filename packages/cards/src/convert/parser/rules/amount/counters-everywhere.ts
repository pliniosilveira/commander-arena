/**
 * The number of counters among the players and the permanents (CR 122.1, 601.2f; Lumbering Megasloth): "for each counter among players and permanents". The engine's `sum` of an
 * `aggregate` of the counters on the battlefield permanents and `countersOnPlayers`.
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-counter-among-players-and-permanents`: "for each counter among players and permanents". Not read: only the players or only the permanents (other
 * rules or none), a kind of counter, a player named ("among your opponents"), the singular "counters", a missing "for each".
 */
export const AMOUNT_FOR_EACH_COUNTER_AMONG_PLAYERS_AND_PERMANENTS = defineRule<IrAmount>({
  id: 'amount.for-each-counter-among-players-and-permanents',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 122.1 (Counters)', 'CR 601.2f (Casting Spells)'],
  examples: [
    'for each counter among players and permanents',
    'For each counter among players and permanents',
  ],
  rejects: [
    'for each counter among players',
    'for each counter among permanents and players',
    'for each +1/+1 counter among players and permanents',
    'for each counters among players and permanents',
    'for each counter among opponents and permanents',
    'for each counter among players and permanents you control',
    'each counter among players and permanents',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each counter among players and permanents(?![\p{L}\p{N}'’ ]|\s+you)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'countersAmongPlayersAndPermanents', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const COUNTERS_EVERYWHERE_AMOUNT_RULES = [
  AMOUNT_FOR_EACH_COUNTER_AMONG_PLAYERS_AND_PERMANENTS,
];
