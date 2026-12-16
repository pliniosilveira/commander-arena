// Sanctuary Blade (Commander 2020): "As this Equipment becomes attached to a creature, choose a color. Equipped creature gets +2/+0 and has protection from the last chosen color. Equip {3}"
// (CR 701.3, 702.16a, 607.2d) read through the whole pipeline: the real lines of the card, the nodes they lower to and the near misses the grammar must not read.
// The engine runs what is lowered in packages/engine/test/scenario-xx-attach-choose-color.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll, withoutFeature } from './parser-p5-helpers';

const lines = [
  'As this Equipment becomes attached to a creature, choose a color.',
  'Equipped creature gets +2/+0 and has protection from the last chosen color.',
  'Equip {3}',
];
const equipment = (text: string) => readAll(text, 'artifact', ['Equipment']).abilities;

describe('"As this Equipment becomes attached to a creature, choose a color." (CR 701.3, 607.2d)', () => {
  test('the real lines of Sanctuary Blade', () => {
    expect(equipment(lines.join('\n'))).toEqual([
      { kind: 'replacement', replacement: { kind: 'asAttachedChoose', what: 'color' } },
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          subject: { kind: 'attached', types: ['creature'] },
          power: 2,
          toughness: 0,
        },
      },
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: { kind: 'attached', types: ['creature'] },
          keyword: { kind: 'protection', from: 'chosenColor' },
        },
      },
      { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['3'] }] } },
    ]);
  });

  test('"the chosen color" is read the same way as "the last chosen color" (SYNTHETIC)', () => {
    const abilities = equipment(
      [lines[0], 'Equipped creature has protection from the chosen color.', lines[2]].join('\n'),
    );
    expect(abilities[1]).toEqual({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached', types: ['creature'] },
        keyword: { kind: 'protection', from: 'chosenColor' },
      },
    });
  });

  test('the choice is not read when the engine does not run it', () => {
    expect(
      withoutFeature('replacement:asAttachedChoose', lines.join('\n'), 'artifact', ['Equipment'])
        .needs,
    ).toContain('replacement:asAttachedChoose');
  });

  test.each([
    ['As this Equipment becomes attached to a creature, you may choose a color.'],
    ['As this Equipment becomes attached to a creature, choose two colors.'],
    ['As this Equipment becomes attached to a land, choose a color.'],
    ['As this Equipment attacks, choose a color.'],
    ['As this Equipment becomes attached to a creature, choose a color'],
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'artifact', ['Equipment']).stoppedAt).toBeDefined();
  });

  test.each([
    ['Equipped creature has protection from the last chosen colors.'],
    ['Equipped creature has protection from the last chosen player.'],
  ])('a wording near it is dropped (SYNTHETIC): %s', (text) => {
    expect(dropped([lines[0], text].join('\n'), 'artifact', ['Equipment']).stoppedAt).toBeDefined();
  });
});
