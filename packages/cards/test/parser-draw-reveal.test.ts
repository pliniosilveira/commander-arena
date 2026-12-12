// The Enduring Enchantments deck (issue 131), Abundance: "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a
// card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order." (CR 614.1a, 616.1, 701.20, 401.4), read as
// the engine's `drawRevealUntil`; the lines near it that the grammar must not read. The engine runs it in packages/engine/test/scenario-xx-draw-reveal.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const ABUNDANCE =
  'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order.';

describe('the replacement of a draw that reveals cards', () => {
  test('the real line: a replacement ability with no parameters', () => {
    expect(readAll(ABUNDANCE, 'enchantment').abilities).toEqual([
      { kind: 'replacement', replacement: { kind: 'drawRevealUntil' } },
    ]);
  });

  test('Pavel Chekov: "in a random order" is the same replacement with the bottom in a random order', () => {
    expect(
      readAll(ABUNDANCE.replace('in any order', 'in a random order'), 'creature').abilities,
    ).toEqual([
      { kind: 'replacement', replacement: { kind: 'drawRevealUntil', bottom: 'random' } },
    ]);
  });

  test.each([
    ['no "you may"', ABUNDANCE.replace('you may instead', 'instead')],
    ['another kind', ABUNDANCE.replace('land or nonland', 'creature or noncreature')],
    ['the top of the library', ABUNDANCE.replace('on the bottom', 'on the top')],
    ['no order', ABUNDANCE.replace(' in any order', '')],
    ['an opponent', ABUNDANCE.replace('If you would', 'If an opponent would')],
  ])('%s is not read', (_name, text) => {
    expect(dropped(text, 'enchantment')).toBeDefined();
  });
});
