/**
 * The lowering of `rules/effect/draw-gap-to-most.ts`: "Each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference." (Tales of
 * the Ancestors, CR 121.1, 402.1, 608.2c, 101.4): the engine's `forEachPlayer` of the players whose hand is smaller than the biggest (`eachPlayerWithFewerThanMost`), each run as
 * themselves (`runsAs: 'each'`), drawing the gap to the biggest hand (`statGapToMost`) read for that player.
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const DRAW_GAP_TO_MOST: Lowering<IrClause, Effects> = {
  head: 'drawGapToMost',
  id: 'lower.draw-gap-to-most',
  needs: [
    'effect:forEachPlayer',
    'effect:draw',
    'selector:eachPlayerWithFewerThanMost',
    'amount:statGapToMost',
  ],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'forEachPlayer',
        players: { kind: 'eachPlayerWithFewerThanMost', stat: 'cardsInHand' },
        runsAs: 'each',
        effect: {
          kind: 'draw',
          player: { kind: 'you' },
          count: { kind: 'statGapToMost', stat: 'cardsInHand' },
        },
      },
    ],
    rule: clause.rule,
  }),
};

export const DRAW_GAP_TO_MOST_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DRAW_GAP_TO_MOST,
];
