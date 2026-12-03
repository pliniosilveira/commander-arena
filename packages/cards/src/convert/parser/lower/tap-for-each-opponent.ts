/**
 * Lowering of `effect.tap-for-each-opponent` (Nihiloor; CR 603.12, 608.2d, 701.26a, 613.1b, 611.2b, rulings 2021-07-23): the engine's `tapForEachOpponent`. The permanents tapped are the
 * controller's untapped creatures; the reflexive ability of each carries it (`moved`, for "the tapped creature's power") and is about the opponent it was tapped for ("that player", the
 * engine's `triggerPlayer` of the ability). Its one target is a creature that player controls with power no more than the tapped creature's, and the control lasts for as long as the
 * controller of the ability controls the permanent with it (`forAsLongAsYouControlThis`, which needs an ability of a permanent: the lowering of the ability checks that).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

export const TAP_FOR_EACH_OPPONENT: Lowering<IrClause, Effects> = {
  head: 'tapForEachOpponent',
  id: 'lower.tap-for-each-opponent',
  needs: [
    'effect:tapForEachOpponent',
    'effect:reflexive',
    'effect:gainControl',
    'selector:powerAtMostMoved',
  ],
  lower(clause) {
    const effect: Effect = {
      kind: 'tapForEachOpponent',
      filter: { types: ['creature'], controller: 'you', tapped: false },
      reflexive: {
        kind: 'reflexive',
        carriesMoved: true,
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { types: ['creature'], controller: 'triggerPlayer', powerAtMostMoved: true },
            },
          },
        ],
        effect: {
          kind: 'gainControl',
          objects: { kind: 'target', id: 't1' },
          duration: 'forAsLongAsYouControlThis',
        },
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};
