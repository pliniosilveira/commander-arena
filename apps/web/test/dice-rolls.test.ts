/**
 * What the dice overlay shows (issue 745): the die rolls and coin flips of a snapshot's steps, grouped by who rolled, the words over them, the
 * faces a die shows while it tumbles and how long it stays.
 */
import type { GameEvent } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import type { AppliedStep } from '../src/game/protocol';
import { stepsForSeat } from '../src/game/seats';
import {
  MAX_ROLLS,
  ROLL_TIMING,
  rollAnnouncement,
  rollDuration,
  rollHeadline,
  rollsOf,
  tumbleFaces,
} from '../src/ui/board/dice-rolls';

const step = (seat: number, ...events: GameEvent[]): AppliedStep => ({
  seat,
  action: { kind: 'pass' },
  events,
});
const die = (seat: number, sides: number, result: number, modifier?: number): GameEvent =>
  modifier === undefined
    ? { kind: 'dieRolled', seat, sides, result }
    : { kind: 'dieRolled', seat, sides, result, modifier };
const coin = (
  seat: number,
  result: 'heads' | 'tails',
  call: 'heads' | 'tails' | null = null,
): GameEvent => ({
  kind: 'coinFlipped',
  seat,
  call,
  result,
  won: call === null ? null : call === result,
});

describe('rollsOf', () => {
  test('a snapshot with no roll shows nothing', () => {
    expect(rollsOf([step(0, { kind: 'libraryShuffled', seat: 0 })])).toEqual([]);
  });

  test('the dice of one roll are one group, with the total of a modified die', () => {
    const groups = rollsOf([
      step(1, die(1, 6, 4), die(1, 6, 2, 1), { kind: 'diceRolled', seat: 1, count: 2 }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.seat).toBe(1);
    expect(groups[0]?.rolls).toEqual([
      { kind: 'die', key: '0.0', sides: 6, result: 4, total: 4 },
      { kind: 'die', key: '0.1', sides: 6, result: 2, modifier: 1, total: 3 },
    ]);
  });

  test("another seat's roll after the first starts a new group, in the order they happened", () => {
    const groups = rollsOf([step(0, die(0, 20, 17)), step(1, coin(1, 'tails', 'heads'))]);
    expect(groups.map((g) => g.seat)).toEqual([0, 1]);
    expect(groups[1]?.rolls[0]).toEqual({
      kind: 'coin',
      key: '1.0',
      call: 'heads',
      result: 'tails',
      won: false,
    });
  });

  test(`at most ${MAX_ROLLS} rolls are shown`, () => {
    const many = Array.from({ length: MAX_ROLLS + 5 }, () => die(0, 6, 3));
    const groups = rollsOf([step(0, ...many)]);
    expect(groups.flatMap((g) => g.rolls)).toHaveLength(MAX_ROLLS);
  });

  test('a table of several humans keeps the rolls in every seat’s steps: they are public', () => {
    const steps = stepsForSeat([step(1, die(1, 20, 9), coin(1, 'heads'))], 0);
    expect(rollsOf(steps)[0]?.rolls).toHaveLength(2);
  });
});

describe('words', () => {
  test('the headline says who rolled what', () => {
    const [one] = rollsOf([step(0, die(0, 20, 17))]);
    const [two] = rollsOf([step(1, die(1, 6, 1), die(1, 6, 5))]);
    const [flip] = rollsOf([step(1, coin(1, 'heads', 'heads'))]);
    const [mixed] = rollsOf([step(0, die(0, 6, 1), coin(0, 'heads'))]);
    if (one === undefined || two === undefined || flip === undefined || mixed === undefined)
      throw new Error('no group');
    expect(rollHeadline(one, 0, 2)).toBe('You roll a d20');
    expect(rollHeadline(two, 0, 2)).toBe('The opponent rolls 2d6');
    expect(rollHeadline(flip, 0, 2)).toBe('The opponent flips a coin');
    expect(rollHeadline(mixed, 0, 2)).toBe('You roll a d6 and flip a coin');
  });

  test('the announcement for a screen reader gives every result', () => {
    const groups = rollsOf([
      step(0, die(0, 20, 17, 2)),
      step(1, coin(1, 'tails', 'heads'), coin(1, 'heads')),
    ]);
    expect(rollAnnouncement(groups, 0, 2)).toBe(
      'You roll a d20: 17 + 2 = 19. The opponent flips 2 coins: tails (lost), heads.',
    );
  });
});

describe('tumbleFaces', () => {
  test('ends on the result, never shows one face twice in a row and stays on the die', () => {
    for (const [sides, result] of [
      [6, 4],
      [20, 20],
      [2, 1],
      [100, 37],
    ] as const) {
      const faces = tumbleFaces(sides, result, 8, 3);
      expect(faces).toHaveLength(8);
      expect(faces.at(-1)).toBe(result);
      for (const [i, face] of faces.entries()) {
        expect(face).toBeGreaterThanOrEqual(1);
        expect(face).toBeLessThanOrEqual(sides);
        if (i > 0) expect(face).not.toBe(faces[i - 1]);
      }
    }
  });

  test('is the same every time for the same die, so a replay looks the same', () => {
    expect(tumbleFaces(20, 7, 8, 1)).toEqual(tumbleFaces(20, 7, 8, 1));
  });
});

test('the overlay stays longer with the tumble, and scales with the speed', () => {
  expect(rollDuration(1, true)).toBe(ROLL_TIMING.tumble + ROLL_TIMING.hold);
  expect(rollDuration(1, false)).toBe(ROLL_TIMING.hold);
  expect(rollDuration(0.5, true)).toBe((ROLL_TIMING.tumble + ROLL_TIMING.hold) / 2);
});
