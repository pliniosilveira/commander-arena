// Sautekh Immortal: the real line lowers to an enters-with-counters replacement counted from the creatures that died this turn.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('enters with a counter for each creature that died this turn', () => {
  test('Elite Troops', () => {
    expect(
      readAll(
        'Elite Troops — ~ enters with a +1/+1 counter on it for each creature that died this turn.',
        'creature',
        ['Necron'],
      ).abilities,
    ).toMatchObject([
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersWithCounters',
          counter: '+1/+1',
          count: { kind: 'diedThisTurn', controller: 'any', types: ['creature'] },
        },
      },
    ]);
  });

  test('two counters for each is dropped, never half read (SYNTHETIC)', () => {
    const text = '~ enters with two +1/+1 counters on it for each creature that died this turn.';
    expect(dropped(text, 'creature', ['Necron']).text).toBe(text);
  });
});
