import { describe, expect, test } from 'vitest';
import { compare, table } from './speed-compare.ts';

const rounds = (...ms: number[]) => ms.map((view) => ({ view }));
const slower = (before: number[], after: number[]) =>
  compare(rounds(...before), rounds(...after))[0]?.slower;

describe('when a version is slower', () => {
  test('over 30%, in every round', () => {
    expect(slower([100, 104, 98], [140, 151, 139])).toBe(true);
  });
  test('not at 25%', () => {
    expect(slower([100, 104, 98], [125, 126, 124])).toBe(false);
  });
  test('not when the rounds of the two overlap: that is the machine', () => {
    expect(slower([100, 145, 98], [140, 151, 139])).toBe(false);
  });
  test('not for a few milliseconds, whatever the ratio', () => {
    expect(slower([5, 5, 5], [15, 15, 15])).toBe(false);
  });
  test('not when it is faster', () => {
    expect(slower([140, 151, 139], [100, 104, 98])).toBe(false);
  });
});

test('the table says what changed and what is over the limit', () => {
  const text = table('T', compare(rounds(100, 100, 100), rounds(150, 150, 150)));
  expect(text).toContain('| view | 100 ms | 150 ms | **50% slower: over the limit** |');
  expect(table('T', compare(rounds(100), rounds(90)))).toContain('| 10% faster |');
});
