// The parts of a sacrifice of several different permanents (CR 701.21a, 118.3, 602.2b), matched without a search over their orders: "Sacrifice ~ and thirteen Blood tokens" has
// thirteen parts with one list of candidates, which a walk over every order would never finish.
import { describe, expect, test } from 'vitest';
import type { ObjectId } from '../src/ids';
import {
  canAssignDistinct,
  distinctAssignments,
  matchesGroups,
} from '../src/rules/sacrifice-groups';

const ids = (n: number): ObjectId[] => Array.from({ length: n }, (_, i) => `o${i}` as const);
const o = (n: number): ObjectId => `o${n}`;

describe('canAssignDistinct', () => {
  test('a part that needs the permanent another part could use gets the other one', () => {
    expect(canAssignDistinct([[o(1), o(2)], [o(1)]])).toBe(true);
    expect(canAssignDistinct([[o(1)], [o(1)]])).toBe(false);
    expect(
      canAssignDistinct([
        [o(1), o(2)],
        [o(1), o(2)],
        [o(1), o(2)],
      ]),
    ).toBe(false);
  });

  test('thirteen parts of one list: payable with thirteen candidates, not with twelve, at once', () => {
    expect(canAssignDistinct(Array.from({ length: 13 }, () => ids(13)))).toBe(true);
    expect(canAssignDistinct(Array.from({ length: 13 }, () => ids(12)))).toBe(false);
  });
});

describe('distinctAssignments', () => {
  test('thirteen parts of one list of thirteen: exactly one set', () => {
    const sets = distinctAssignments(Array.from({ length: 13 }, () => ids(13)));
    expect(sets).toHaveLength(1);
    expect(new Set(sets[0]).size).toBe(13);
  });

  test('thirteen parts of one list of fourteen: each set of thirteen once (fourteen of them)', () => {
    const groups = Array.from({ length: 13 }, () => ids(14));
    const sets = distinctAssignments(groups);
    expect(sets).toHaveLength(14);
    for (const set of sets) expect(matchesGroups(set, groups)).toBe(true);
  });

  test('different lists keep their own sets: a Swamp and a Forest, one land of both types', () => {
    const sets = distinctAssignments([
      [o(1), o(3)],
      [o(2), o(3)],
    ]);
    expect(sets.map((s) => [...s].sort().join('+')).sort()).toEqual(['o1+o2', 'o1+o3', 'o2+o3']);
  });
});
