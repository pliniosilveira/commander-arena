// Enhanced Evolution deck (issue 198), group G1: "the number of times ~ has mutated" (the engine's `timesMutated`, CR 702.140c, 730.2) after "where X is" and in the number of targets
// of "tap up to X target creatures". The real lines of Insatiable Hemophage and Archipelagore are read through the grammar with no override; the other lines are the near misses the
// grammar must not read. The engine runs what is lowered in scenario-enhanced-evolution-g1.test.ts.
import { describe, expect, test } from 'vitest';

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { readAll, read as readFace, withoutFeature } from './parser-p5-helpers';

const NOT_READ = (text: string) => {
  const parsed = readFace(text, 'creature');
  expect(parsed.abilities, text).toEqual([]);
  expect(parsed.unparsed, text).toHaveLength(1);
};

const MUTATED = { kind: 'timesMutated' } as const;
const MUTATES = { kind: 'mutates', what: { kind: 'this' } } as const;

describe('Insatiable Hemophage: "each opponent loses X life and you gain X life, where X is the number of times ~ has mutated"', () => {
  test('the real line: both amounts are the times the creature has mutated', () => {
    expect(
      readAll(
        'Whenever ~ mutates, each opponent loses X life and you gain X life, where X is the number of times ~ has mutated.',
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'triggered',
        trigger: MUTATES,
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: MUTATED },
            { kind: 'gainLife', player: { kind: 'you' }, amount: MUTATED },
          ],
        },
      },
    ]);
  });

  test('"equal to" reads it too', () => {
    expect(
      readAll(
        'Whenever ~ mutates, you gain life equal to the number of times ~ has mutated.',
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'triggered',
        trigger: MUTATES,
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: MUTATED },
      },
    ]);
  });
});

describe('Archipelagore: "tap up to X target creatures, where X is the number of times ~ has mutated"', () => {
  test("the real line: up to that many targets, tapped, which do not untap during their controller's next untap step", () => {
    expect(
      readAll(
        "Whenever ~ mutates, tap up to X target creatures, where X is the number of times ~ has mutated. Those creatures don't untap during their controller's next untap step.",
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'triggered',
        trigger: MUTATES,
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
            upToAmount: MUTATED,
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'tap', objects: { kind: 'target', id: 't1' } },
            {
              kind: 'restrict',
              objects: { kind: 'target', id: 't1' },
              restriction: 'doesntUntap',
              duration: 'untilNextUntapStep',
            },
          ],
        },
      },
    ]);
  });
});

describe('near misses are not read', () => {
  test.each([
    // Another creature's count is not a thing the engine reads.
    'Whenever ~ mutates, you gain X life, where X is the number of times that creature has mutated.',
    'Whenever ~ mutates, you gain X life, where X is the number of times it has mutated.',
    'Whenever ~ mutates, you gain X life, where X is the number of times target creature has mutated.',
    // Not the words of the amount.
    'Whenever ~ mutates, you gain X life, where X is the times ~ has mutated.',
    'Whenever ~ mutates, you gain X life, where X is the number of times ~ mutated.',
  ])('%s', (text) => {
    NOT_READ(text);
  });

  test('the line names the feature the engine lacks (D-068)', () => {
    const text =
      'Whenever ~ mutates, each opponent loses X life and you gain X life, where X is the number of times ~ has mutated.';
    const missing = withoutFeature('amount:timesMutated', text, 'creature');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('amount:timesMutated');
    expect(DECLARED_NEEDS).toContain('amount:timesMutated');
  });
});
