// Draconic Rage deck, group 3b (Berserker's Frenzy): the lowering of the real text (the cast restriction, "Roll two d20 and ignore the lower roll", and the two rows of its results
// table) and the near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-berserkers-frenzy.test.ts. CR 509.1, 509.1c, 706.3, 706.6.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const TEXT = [
  'Cast ~ only before combat or during combat before blockers are declared.',
  'Roll two d20 and ignore the lower roll.',
  '1—14 | Choose any number of creatures. They block this turn if able.',
  '15—20 | You choose which creatures block this turn and how those creatures block.',
].join('\n');

describe("Berserker's Frenzy: the real text", () => {
  test('the cast restriction, then the roll with the two rows', () => {
    const { abilities, spell, unparsed } = readAll(TEXT, 'instant');
    expect(unparsed).toEqual([]);
    expect(abilities).toEqual([
      {
        kind: 'static',
        static: { kind: 'cantCastThis' },
        condition: { kind: 'not', term: { kind: 'beforeBlockers' } },
      },
    ]);
    expect(spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'rollDie', sides: 20, ignoreLowest: true },
        {
          kind: 'conditional',
          condition: { kind: 'dieResult', compare: { cmp: 'atMost', value: 14 } },
          effect: {
            kind: 'sequence',
            effects: [
              {
                kind: 'chooseObjects',
                id: 'm1',
                filter: { types: ['creature'] },
                count: 1,
                anyNumber: true,
              },
              {
                kind: 'restrict',
                objects: { kind: 'chosen', id: 'm1' },
                restriction: 'mustBlock',
                duration: 'untilEndOfTurn',
              },
            ],
          },
        },
        {
          kind: 'conditional',
          condition: { kind: 'dieResult', compare: { cmp: 'atLeast', value: 15 } },
          effect: { kind: 'controlBlocks' },
        },
      ],
    });
  });
});

describe('near misses are not read', () => {
  test('"They block this turn if able" with no choice before it', () => {
    const parsed = read('They block this turn if able.', 'instant');
    expect(parsed.spell).toBeNull();
    expect(parsed.unparsed).toHaveLength(1);
  });

  test('another cast restriction or another roll is not read', () => {
    for (const text of [
      'Cast ~ only before blockers are declared.',
      'Cast ~ only before combat.',
      'Roll two d20 and ignore the higher roll.\n1—14 | You gain 1 life.\n15—20 | Draw a card.',
    ]) {
      const parsed = read(text, 'instant');
      expect(parsed.unparsed.length, text).toBeGreaterThan(0);
    }
  });

  test('a table that leaves a result without a row is not read', () => {
    const parsed = read(
      [
        'Roll two d20 and ignore the lower roll.',
        '1—14 | Choose any number of creatures. They block this turn if able.',
        '16—20 | You choose which creatures block this turn and how those creatures block.',
      ].join('\n'),
      'instant',
    );
    expect(parsed.spell).toBeNull();
  });
});
