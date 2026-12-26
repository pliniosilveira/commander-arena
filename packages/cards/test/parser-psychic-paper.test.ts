// Psychic Paper: "As this Equipment becomes attached to a creature, choose a creature card name and a creature type. Equipped creature has ward {1}, it can't be blocked, and its name and
// creature type are the last chosen name and creature type. Equip {2}" (CR 701.3, 612.8, 607.2d) read through the whole pipeline: the real lines of the card, the nodes they lower to
// and the near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-xx-psychic-paper.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll, withoutFeature } from './parser-p5-helpers';

const lines = [
  'As this Equipment becomes attached to a creature, choose a creature card name and a creature type.',
  "Equipped creature has ward {1}, it can't be blocked, and its name and creature type are the last chosen name and creature type.",
  'Equip {2}',
];
const attached = { kind: 'attached', types: ['creature'] };
const equipment = (text: string) => readAll(text, 'artifact', ['Equipment']).abilities;

describe('Psychic Paper', () => {
  test('the real lines', () => {
    expect(equipment(lines.join('\n'))).toEqual([
      {
        kind: 'replacement',
        replacement: { kind: 'asAttachedChoose', what: 'cardNameAndType' },
      },
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: attached,
          keyword: { kind: 'ward', cost: [{ kind: 'mana', symbols: ['1'] }] },
        },
      },
      {
        kind: 'static',
        static: { kind: 'restriction', subject: attached, restriction: 'cantBeBlocked' },
      },
      { kind: 'static', static: { kind: 'nameAndTypeAsChosen', subject: attached } },
      { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['2'] }] } },
    ]);
  });

  test.each([['replacement:asAttachedChoose'], ['static:nameAndTypeAsChosen']] as const)(
    'is not read when the engine does not run %s',
    (feature) => {
      expect(withoutFeature(feature, lines.join('\n'), 'artifact', ['Equipment']).needs).toContain(
        feature,
      );
    },
  );

  test.each([
    ['As this Equipment becomes attached to a creature, choose a creature type.'],
    ['As this Equipment becomes attached to a creature, choose a card name and a creature type.'],
    ["Equipped creature has ward {1}, it can't be blocked, and its name is the last chosen name."],
    [
      "Equipped creature has ward {1}, it can't attack, and its name and creature type are the last chosen name and creature type.",
    ],
  ])('a wording near it is dropped (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'artifact', ['Equipment']).stoppedAt).toBeDefined();
  });
});
