/**
 * Lowering of "Choose a creature at random. You gain control of that creature until end of turn. Untap it. It gains haste until end of turn. Then destroy all other creatures." (The Nipton
 * Lottery; CR 701.13, 608.2d, 613.1b, 701.26a, 701.8): the engine's `chooseObjects` at random, the effects that name what it chose, and the destruction of every other creature.
 */
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const CHOSEN_ID = 'random-creature';

const RANDOM_CREATURE_TAKEOVER: Lowering<IrClause, Effects> = {
  head: 'randomCreatureTakeover',
  id: 'lower.random-creature-takeover',
  needs: [
    'effect:chooseObjects',
    'selector:chooseObjectsAtRandom',
    'selector:chosen',
    'effect:gainControl',
    'effect:untap',
    'effect:grantKeyword',
    'effect:destroy',
  ],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'chooseObjects',
        id: CHOSEN_ID,
        filter: { types: ['creature'] },
        count: 1,
        atRandom: true,
      },
      {
        kind: 'gainControl',
        objects: { kind: 'chosen', id: CHOSEN_ID },
        duration: 'untilEndOfTurn',
      },
      { kind: 'untap', objects: { kind: 'chosen', id: CHOSEN_ID } },
      {
        kind: 'grantKeyword',
        objects: { kind: 'chosen', id: CHOSEN_ID },
        keyword: { kind: 'haste' },
        duration: 'untilEndOfTurn',
      },
      {
        kind: 'destroy',
        objects: {
          kind: 'each',
          filter: { types: ['creature'] },
          except: { kind: 'chosen', id: CHOSEN_ID },
        },
      },
    ],
    rule: clause.rule,
  }),
};

export const RANDOM_TAKEOVER_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  RANDOM_CREATURE_TAKEOVER,
];
