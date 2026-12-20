/**
 * Lowering of Torment of Hailfire's process (`effect.repeat-each-opponent-unless`). Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { lowerAmount } from './amounts';
import { arg, type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * "Repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card." (CR 608.2c, 118.12a, 101.4):
 * the engine's `repeat` X times of a `forEachPlayer` of the opponents, each of whom acts for themselves (`runsAs: 'each'`, so "you" in it is that opponent), of an `unlessPays` by that
 * player with the sacrifice as `cost` and the discard as the other cost, whose effect is that player's loss of life.
 */
const REPEAT_EACH_OPPONENT_UNLESS: Lowering<IrClause, Effects> = {
  head: 'repeatEachOpponentUnless',
  id: 'lower.repeat-each-opponent-unless',
  needs: [
    'effect:repeat',
    'effect:forEachPlayer',
    'effect:unlessPays',
    'effect:loseLife',
    'cost:sacrifice',
    'cost:discard',
  ],
  lower(clause, ctx) {
    const times = arg(clause, 'times');
    const life = arg(clause, 'life');
    const what = arg(clause, 'what');
    const discard = arg(clause, 'discard');
    if (
      times?.kind !== 'x' ||
      life?.kind !== 'number' ||
      what?.kind !== 'noun' ||
      discard?.kind !== 'number'
    ) {
      return failure(clause);
    }
    const count = lowerAmount(times, ctx, clause.rule);
    if (!count.ok) return count;
    const filter = lowerFilter({ ...what, filter: withoutZone(what.filter) });
    if (!filter.ok) return filter;
    const you = { kind: 'you' } as const;
    const effect: Effect = {
      kind: 'repeat',
      times: count.value,
      effect: {
        kind: 'forEachPlayer',
        players: { kind: 'eachOpponent' },
        runsAs: 'each',
        effect: {
          kind: 'unlessPays',
          player: you,
          cost: [{ kind: 'sacrifice', what: filter.value }],
          orCosts: [[{ kind: 'discard', count: discard.value }]],
          effect: { kind: 'loseLife', player: you, amount: life.value },
        },
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const REPEAT_UNLESS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REPEAT_EACH_OPPONENT_UNLESS,
];
