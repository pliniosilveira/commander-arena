/**
 * Lowering of Kynaios and Tiro of Meletis (issue 140): "Each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card." The engine's
 * `eachPlayerMayPutFromHand` of `eachPlayer` (CR 101.4, 608.2d, 603.6a: the players choose in turn order, then the cards enter together under their owners' control) and a `draw` of
 * `actedThisWay` `put` with `didnt` over `eachOpponent` (CR 608.2c).
 */

import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

const EACH_PLAYER_MAY_PUT_FROM_HAND_THEN_DIDNT_DRAW: Lowering<IrClause, Effects> = {
  head: 'eachPlayerMayPutFromHandThenDidntDraw',
  id: 'lower.each-player-may-put-from-hand-then-didnt-draw',
  needs: [
    'effect:eachPlayerMayPutFromHand',
    'effect:draw',
    'selector:eachPlayer',
    'selector:eachOpponent',
    'selector:actedThisWay',
  ],
  lower(clause) {
    const card = arg(clause, 'card');
    if (card?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(card);
    if (!filter.ok) return filter;
    return {
      ok: true,
      value: [
        { kind: 'eachPlayerMayPutFromHand', players: { kind: 'eachPlayer' }, filter: filter.value },
        {
          kind: 'draw',
          player: {
            kind: 'actedThisWay',
            act: 'put',
            didnt: true,
            of: { kind: 'eachOpponent' },
          },
          count: 1,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const PLAYERS_PUT_FROM_HAND_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EACH_PLAYER_MAY_PUT_FROM_HAND_THEN_DIDNT_DRAW,
];
