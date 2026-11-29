// Disguise (CR 702.168): "Disguise {G}" lowers to the `disguise` entry of the face's `alternativeCosts`, whose cost is the DISGUISE cost (what turns the permanent face up); the
// {3} of the face-down cast, the ward {2} and everything else are the engine's. The real line is that of Nervous Gardener ("Disguise {G}"), with its reminder text; the rest is
// SYNTHETIC. That the engine runs it is in packages/engine/test/scenario-xx-disguise.test.ts.
import type { AlternativeCost } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const disguise = (...symbols: string[]): AlternativeCost => ({
  kind: 'disguise',
  cost: [{ kind: 'mana', symbols }],
});

describe('keyword.disguise (CR 702.168a)', () => {
  test.each([
    ['Disguise {G}', ['G']],
    ['Disguise {1}{U}', ['1', 'U']],
  ])('the line "%s" is the disguise cost of the face', (text, symbols) => {
    expect(readAll(text, 'creature').alternativeCosts).toEqual([disguise(...symbols)]);
  });

  test('the reminder text of the card is dropped by the normalizer', () => {
    const parsed = readAll(
      'Disguise {G} (You may cast this card face down for {3} as a 2/2 creature with ward {2}. Turn it face up any time for its disguise cost.)',
      'creature',
    );
    expect(parsed.alternativeCosts).toEqual([disguise('G')]);
    expect(parsed.abilities).toEqual([]);
  });

  test('a disguise cost that is not plain mana is not read', () => {
    for (const text of ['Disguise—Pay 3 life.', 'Disguise {X}{R}', 'Disguise {R/G}']) {
      expect(read(text, 'creature').alternativeCosts).toEqual([]);
    }
  });
});
