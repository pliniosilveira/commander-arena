/**
 * Lowering of Oath of Druids' instruction (CR 115.1, 608.2b, 608.2d, 701.20a): a target slot that the player whose upkeep it is chooses (an opponent of that player with more creatures than
 * they have), then that player's offer to reveal until a creature card, which they put onto the battlefield, the other cards revealed into their graveyard. Only the body of a triggered
 * ability about each player's upkeep, with no other target. Same contract as effects.ts: it declares the engine features it needs.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { Lowering } from './types';

const OPPONENT_AHEAD_REVEALS: Lowering<IrClause, Effects> = {
  head: 'opponentAheadReveals',
  id: 'lower.opponent-ahead-on-creatures-reveals',
  needs: [
    'selector:target',
    'selector:targetChosenBy',
    'selector:targetOpponentOfTriggerPlayer',
    'effect:playersMay',
    'effect:revealUntil',
  ],
  lower(clause, ctx) {
    if (
      ctx.owner !== 'ability' ||
      !ctx.triggeredBody ||
      ctx.thatPlayer?.selector.kind !== 'triggerPlayer' ||
      ctx.targets.length > 0
    ) {
      return failure(clause);
    }
    ctx.targets.push({
      id: 't1',
      what: {
        kind: 'player',
        filter: 'opponentOfTriggerPlayer',
        moreThanTriggerPlayer: 'creatures',
      },
      chosenBy: 'triggerPlayer',
    });
    return {
      ok: true,
      value: [
        {
          kind: 'playersMay',
          players: { kind: 'triggerPlayer' },
          runsAs: 'chooser',
          effect: {
            kind: 'revealUntil',
            filter: { types: ['creature'] },
            put: 'battlefield',
            rest: 'graveyard',
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const OATH_REVEAL_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  OPPONENT_AHEAD_REVEALS,
];
