/**
 * Lowering of "Each player secretly votes for up to one creature, then those votes are revealed. If no creature got votes, each player draws a card. Otherwise, destroy each creature with
 * the most votes or tied for most votes." (Vault 11: Voter's Dilemma; CR 701.38a, 701.38b, 121.1, 701.8): the engine's secret `voteFor` of creatures with `upToOne`, and a `conditional` on
 * `noObjectVotes` whose two sides are a draw for each player and the destruction of the creatures with the most votes (every one of a tie).
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const VOTE_CREATURE_OR_DRAW: Lowering<IrClause, Effects> = {
  head: 'voteCreatureOrDraw',
  id: 'lower.vote-creature-or-draw',
  needs: [
    'effect:voteFor',
    'selector:voteUpToOne',
    'effect:conditional',
    'condition:noObjectVotes',
    'effect:forEachPlayer',
    'effect:draw',
    'effect:destroy',
    'selector:mostVotedObjects',
  ],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'voteFor',
        choices: { kind: 'objects', filter: { zone: 'battlefield', types: ['creature'] } },
        startingWith: 'you',
        secret: true,
        upToOne: true,
      },
      {
        kind: 'conditional',
        condition: { kind: 'noObjectVotes' },
        effect: {
          kind: 'forEachPlayer',
          players: { kind: 'eachPlayer' },
          runsAs: 'each',
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
        else: { kind: 'destroy', objects: { kind: 'mostVotedObjects' } },
      },
    ],
    rule: clause.rule,
  }),
};

export const VOTE_CREATURE_OR_DRAW_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  VOTE_CREATURE_OR_DRAW,
];
