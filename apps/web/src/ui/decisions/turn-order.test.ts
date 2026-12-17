import { describe, expect, test } from 'vitest';
import { placeWord, turnPlace } from './turn-order';

describe('the turn order shown before a game starts', () => {
  test('the starting player is first and the others follow by seat number', () => {
    expect([0, 1, 2, 3].map((seat) => turnPlace(seat, 0, 4))).toEqual([1, 2, 3, 4]);
  });

  test('the order wraps around the table from the starting player', () => {
    expect([0, 1, 2, 3].map((seat) => turnPlace(seat, 2, 4))).toEqual([3, 4, 1, 2]);
    expect([0, 1].map((seat) => turnPlace(seat, 1, 2))).toEqual([2, 1]);
  });

  test('places are written 1st to 4th', () => {
    expect([1, 2, 3, 4].map(placeWord)).toEqual(['1st', '2nd', '3rd', '4th']);
  });
});
