// Bellowing Mauler (CR 101.4, 118.12a, 608.2d, 701.21a): "each player loses 4 life unless they sacrifice a nontoken creature of their choice." The real line is the acceptance card of the
// golden corpus; the other lines are SYNTHETIC siblings and near misses. Each player of the group answers for themselves: the engine's `forEachPlayer` that runs as each, with an
// `unlessPays` of "you" inside it.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll } from './parser-p5-helpers';

const YOU = { kind: 'you' } as const;
const NONTOKEN_CREATURE = { types: ['creature'], token: false } as const;
const END_STEP = { kind: 'endStep', whose: 'you' } as const;

const unlessEach = (players: 'eachPlayer' | 'eachOpponent', amount: number, effect: object) => ({
  kind: 'forEachPlayer',
  players: { kind: players },
  runsAs: 'each',
  effect: {
    kind: 'unlessPays',
    player: YOU,
    cost: [{ kind: 'sacrifice', what: NONTOKEN_CREATURE }],
    effect: { ...effect, player: YOU, amount },
  },
});

describe('"each player ... unless they sacrifice"', () => {
  test('Bellowing Mauler: each player loses 4 life unless they sacrifice a nontoken creature', () => {
    const parsed = readAll(
      'At the beginning of your end step, each player loses 4 life unless they sacrifice a nontoken creature of their choice.',
      'creature',
      ['Ogre', 'Warrior'],
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: END_STEP,
        effect: unlessEach('eachPlayer', 4, { kind: 'loseLife' }),
      },
    ]);
  });

  test('SYNTHETIC: each opponent, and a sacrifice with no "of their choice"', () => {
    const parsed = readAll(
      'At the beginning of your end step, each opponent loses 2 life unless they sacrifice a creature.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: END_STEP,
        effect: {
          ...unlessEach('eachOpponent', 2, { kind: 'loseLife' }),
          effect: {
            kind: 'unlessPays',
            player: YOU,
            cost: [{ kind: 'sacrifice', what: { types: ['creature'] } }],
            effect: { kind: 'loseLife', player: YOU, amount: 2 },
          },
        },
      },
    ]);
  });

  test('an effect the engine does not run for each player on their own is not read', () => {
    const parsed = read(
      'At the beginning of your end step, each player discards a card unless they sacrifice a creature.',
      'creature',
    );
    expect(parsed.abilities).toEqual([]);
    expect(
      dropped(
        'At the beginning of your end step, each player discards a card unless they sacrifice a creature.',
        'creature',
      ).reason,
    ).toBeDefined();
  });
});
