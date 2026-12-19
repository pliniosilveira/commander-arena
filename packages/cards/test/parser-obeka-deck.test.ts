// Issue 1130 (Obeka deck): the grammar of the lines that blocked the deck. The REAL lines are the Oracle text of the cards (the golden corpus holds them); the others are near misses the
// grammar must not read.
import { describe, expect, test } from 'vitest';
import { read, withoutFeature } from './parser-p5-helpers';

const TYRANT =
  'At the beginning of your upkeep, each player loses 1 life. Put a +1/+1 counter on this creature for each 1 life lost this way.';

describe('Blood Tyrant: "for each 1 life lost this way" (CR 119.3, 608.2c)', () => {
  test('the real line: the loss, then counters for the life lost', () => {
    const parsed = read(TYRANT, 'creature');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'loseLife', player: { kind: 'eachPlayer' }, amount: 1 },
            {
              kind: 'addCounters',
              objects: { kind: 'this' },
              counter: '+1/+1',
              count: { kind: 'lifeLostThisWay' },
            },
          ],
        },
      },
    ]);
  });

  test('without the engine feature the line is flagged, not half run', () => {
    const first = withoutFeature('amount:lifeLostThisWay', TYRANT, 'creature');
    expect(first.reason).toBe('notRunnable');
  });

  test.each([
    [
      'no loss before it',
      'At the beginning of your upkeep, put a +1/+1 counter on this creature for each 1 life lost this way.',
    ],
    ['two life', TYRANT.replace('each 1 life', 'each 2 life')],
  ])('not read: %s', (_name, text) => {
    const parsed = read(text, 'creature');
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });
});
