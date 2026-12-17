// The turn-order helpers (Aeon Engine, rulings of 2019-08-23; CR 103.1 gives the default order, CR 101.4 the use of it). `seatsInOrder`, `seatAfter`, `turnOrderRank`,
// `seatsInOrderAll` and `apnapOrder` follow `GameState.turnOrderReversed`; `playerToLeftOf` and `playerToRightOf` are the seats as they sit (CR 803.1b) and never do.
import { describe, expect, test } from 'vitest';
import type { SeatId } from '../src/ids';
import { apnapOrder } from '../src/rules/select';
import {
  playerToLeftOf,
  playerToRightOf,
  seatAfter,
  seatsInOrder,
  seatsInOrderAll,
  turnOrderRank,
  turnOrderStep,
} from '../src/state/ops';
import type { GameState } from '../src/state/types';
import { scenario } from '../src/testing/index';

const FILLER = Array.from({ length: 4 }, () => 'Island');

/** A game of `n` seats with `active` to move, optionally reversed, and the seats `lost` out of the game. */
function table(
  n: number,
  opts: { reversed?: boolean; active?: SeatId; lost?: readonly SeatId[] } = {},
): GameState {
  const b = scenario({ seats: n });
  for (let seat = 0; seat < n; seat += 1) b.seat(seat).library(...FILLER);
  const base = b
    .at('precombatMain', {
      active: opts.active ?? 0,
      ...(opts.reversed === true ? { turnOrderReversed: true as const } : {}),
    })
    .build().state;
  return {
    ...base,
    seats: base.seats.map((s) => (opts.lost?.includes(s.id) ? { ...s, hasLost: true } : s)),
  };
}

describe('turnOrderStep', () => {
  test('is 1 in the default order and -1 reversed', () => {
    expect(turnOrderStep(table(3))).toBe(1);
    expect(turnOrderStep(table(3, { reversed: true }))).toBe(-1);
  });
});

describe('seatAfter, turnOrderRank, seatsInOrder, seatsInOrderAll', () => {
  test.each([2, 3, 4, 6])('%i seats, default order: each seat is followed by the next', (n) => {
    const state = table(n);
    for (let seat = 0; seat < n; seat += 1) {
      expect(seatAfter(state, seat)).toBe((seat + 1) % n);
      expect(seatsInOrder(state, seat)).toEqual(
        Array.from({ length: n }, (_, i) => (seat + i) % n),
      );
    }
    expect(turnOrderRank(state, 0, 1)).toBe(1);
    expect(turnOrderRank(state, 1, 0)).toBe(n - 1);
    expect(turnOrderRank(state, 2 % n, 2 % n)).toBe(0);
  });

  test.each([3, 4, 6])('%i seats, reversed: each seat is followed by the one before it', (n) => {
    const state = table(n, { reversed: true });
    for (let seat = 0; seat < n; seat += 1) {
      expect(seatAfter(state, seat)).toBe((seat - 1 + n) % n);
      expect(seatsInOrder(state, seat)).toEqual(
        Array.from({ length: n }, (_, i) => (seat - i + n) % n),
      );
      expect(seatsInOrderAll(state, seat)).toEqual(seatsInOrder(state, seat));
    }
    expect(turnOrderRank(state, 0, 1)).toBe(n - 1);
    expect(turnOrderRank(state, 1, 0)).toBe(1);
  });

  test('two seats: reversing changes nothing (ruling 2019-08-23)', () => {
    const plain = table(2);
    const reversed = table(2, { reversed: true });
    for (const seat of [0, 1]) {
      expect(seatAfter(reversed, seat)).toBe(seatAfter(plain, seat));
      expect(seatsInOrder(reversed, seat)).toEqual(seatsInOrder(plain, seat));
      for (const other of [0, 1]) {
        expect(turnOrderRank(reversed, seat, other)).toBe(turnOrderRank(plain, seat, other));
      }
    }
  });

  test('seatsInOrder skips the seats that have left, seatAfter and seatsInOrderAll do not', () => {
    const state = table(4, { reversed: true, lost: [3] });
    expect(seatsInOrder(state, 0)).toEqual([0, 2, 1]);
    expect(seatAfter(state, 0)).toBe(3);
    expect(seatsInOrderAll(state, 0)).toEqual([0, 3, 2, 1]);
    const plain = table(4, { lost: [1] });
    expect(seatsInOrder(plain, 0)).toEqual([0, 2, 3]);
    expect(seatAfter(plain, 0)).toBe(1);
  });
});

describe('apnapOrder (CR 101.4)', () => {
  test('the active player first, then the others in turn order', () => {
    expect(apnapOrder(table(4, { active: 1 }), [0, 1, 2, 3])).toEqual([1, 2, 3, 0]);
    expect(apnapOrder(table(4, { active: 1, reversed: true }), [0, 1, 2, 3])).toEqual([1, 0, 3, 2]);
  });

  test('keeps each seat once and sorts only the seats given', () => {
    const state = table(6, { active: 2, reversed: true });
    expect(apnapOrder(state, [5, 1, 5, 4])).toEqual([1, 5, 4]);
  });

  test('two seats: the same either way', () => {
    expect(apnapOrder(table(2, { active: 1, reversed: true }), [0, 1])).toEqual([1, 0]);
  });
});

describe('playerToLeftOf, playerToRightOf: physical seating, not turn order (CR 803.1b)', () => {
  test.each([false, true])('with the turn order reversed: %s', (reversed) => {
    const state = table(4, { reversed });
    expect(playerToLeftOf(state, 0)).toBe(1);
    expect(playerToRightOf(state, 0)).toBe(3);
    expect(playerToLeftOf(state, 3)).toBe(0);
    expect(playerToRightOf(state, 1)).toBe(0);
  });

  test('they skip seats that have left, and are null for the last player', () => {
    const state = table(3, { reversed: true, lost: [1] });
    expect(playerToLeftOf(state, 0)).toBe(2);
    expect(playerToRightOf(state, 0)).toBe(2);
    const alone = table(3, { lost: [1, 2] });
    expect(playerToLeftOf(alone, 0)).toBeNull();
    expect(playerToRightOf(alone, 0)).toBeNull();
  });
});
