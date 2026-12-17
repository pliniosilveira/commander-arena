// The place-based score of two agents at a table (issue 624, `table-duel.ts`), on SYNTHETIC game records: no game is played.
import type { TableGame } from '@commander-arena/ai';
import { describe, expect, test } from 'vitest';
import { pairScore, summarize } from './benchmark-stats.ts';
import { othersOf, outcomeOf, placeOf, relativeScore } from './table-duel.ts';

/** A SYNTHETIC game record: `places` by seat, the agents rotated by `rotation`. */
const game = (places: number[], rotation = 0, winnerSeat: number | null = null): TableGame => ({
  seed: 1,
  deck: 0,
  rotation,
  winner: winnerSeat === null ? null : (winnerSeat - rotation + places.length) % places.length,
  winnerSeat,
  end: 'result',
  drew: false,
  turns: 10,
  places,
  startingSeat: 0,
});

describe('the place-based score', () => {
  test('agent k sat in seat (k + rotation) % seats', () => {
    const g = game([3, 1, 4, 2], 1, 1);
    expect(placeOf(g, 0, 4)).toBe(1);
    expect(placeOf(g, 3, 4)).toBe(3);
    expect(outcomeOf(g, 0)).toBe('win');
    expect(outcomeOf(g, 1)).toBe('loss');
  });

  test('a win against rivals who all went out scores 1, the first out 0', () => {
    const g = game([1, 2, 3, 4], 0, 0);
    expect(relativeScore(g, 0, othersOf(0, 4), 4)).toBe(1);
    expect(relativeScore(g, 3, othersOf(3, 4), 4)).toBe(0);
  });

  test('two seats give the duel score', () => {
    const g = game([1, 2], 0, 0);
    expect(relativeScore(g, 0, [1], 2)).toBe(1);
    expect(relativeScore(g, 1, [0], 2)).toBe(0);
    expect(relativeScore(game([1, 1]), 0, [1], 2)).toBe(0.5);
  });

  test('over the rotations of one seed, an agent scores exactly 1/2 against copies of itself', () => {
    // The same game in every rotation (copies play the same moves): the places stay with the seats.
    const places = [2, 4, 1, 3];
    const games = [0, 1, 2, 3].map((r) => game(places, r, 2));
    const scores = games.map((g) => relativeScore(g, 0, othersOf(0, 4), 4));
    expect(scores.reduce((a, b) => a + b, 0) / scores.length).toBeCloseTo(0.5, 12);
  });

  test('a pair of a table scores the mean of its game scores', () => {
    const p = {
      seed: 1,
      deck: 0,
      games: ['win', 'loss', 'loss'] as const,
      turns: [10, 20, 30],
      scores: [1, 0.25, 0.5],
    };
    expect(pairScore(p)).toBeCloseTo(0.5833333, 6);
    expect(summarize([p])).toMatchObject({ games: 3, wins: 1, losses: 2, averageTurns: 20 });
  });
});
