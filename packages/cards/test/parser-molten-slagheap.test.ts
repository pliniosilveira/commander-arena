// Molten Slagheap (issue 156): "{1}, Remove X storage counters from ~: Add X mana in any combination of {B} and/or {R}." The first line is the real Oracle text of the acceptance card of
// the golden corpus read through the whole pipeline; the others are SYNTHETIC siblings and the near misses the grammar must not read. The engine runs what is lowered in
// packages/engine/test/scenario-xx-remove-counters-combination-mana.test.ts, with a SYNTHETIC card of the same shape.
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { BLOCKED } from './blocked-features';
import { read, readAll, withoutFeature } from './parser-p5-helpers';

const SLAG =
  '{1}, Remove X storage counters from this artifact: Add X mana in any combination of {B} and/or {R}.';

describe('"Remove X storage counters from ~: Add X mana in any combination of {B} and/or {R}." (CR 107.3, 106.1b, 118.3, 122.1, 605.3b)', () => {
  test('the real ability: a mana ability whose X is the counters removed, each mana of a listed color', () => {
    expect(readAll(SLAG, 'artifact').abilities).toEqual([
      {
        kind: 'mana',
        cost: [
          { kind: 'mana', symbols: ['1'] },
          { kind: 'removeCountersAnyNumber', counter: 'storage' },
        ],
        production: {
          kind: 'perCounterRemovedCombination',
          colors: ['B', 'R'],
          counter: 'storage',
        },
      },
    ]);
  });

  test('another kind of counter, three colors and no mana cost (SYNTHETIC)', () => {
    expect(
      readAll(
        'Remove X charge counters from this artifact: Add X mana in any combination of {W}, {U}, and/or {G}.',
        'artifact',
      ).abilities,
    ).toEqual([
      {
        kind: 'mana',
        cost: [{ kind: 'removeCountersAnyNumber', counter: 'charge' }],
        production: {
          kind: 'perCounterRemovedCombination',
          colors: ['W', 'U', 'G'],
          counter: 'charge',
        },
      },
    ]);
  });

  test.each([
    // X in the mana but not in the cost, and the cost of another number
    '{1}, Remove two storage counters from this artifact: Add X mana in any combination of {B} and/or {R}.',
    '{1}, Remove any number of storage counters from this artifact: Add X mana in any combination of {B} and/or {R}.',
    '{1}, Remove all storage counters from this artifact: Add X mana in any combination of {B} and/or {R}.',
    '{1}: Add X mana in any combination of {B} and/or {R}.',
    // X in the cost and a mana that does not count it
    '{1}, Remove X storage counters from this artifact: Add {B}{R}.',
    '{1}, Remove X storage counters from this artifact: Add two mana in any combination of {B} and/or {R}.',
    '{1}, Remove X storage counters from this artifact: Add X mana in any combination of colors.',
    // a color twice, one color, a color that is not one of the five
    '{1}, Remove X storage counters from this artifact: Add X mana in any combination of {B} and/or {B}.',
    '{1}, Remove X storage counters from this artifact: Add X mana in any combination of {B}.',
    '{1}, Remove X storage counters from this artifact: Add X mana in any combination of {B} and/or {C}.',
    // another cost that touches counters or gives up a permanent
    '{1}, Remove a storage counter, Remove X storage counters from this artifact: Add X mana in any combination of {B} and/or {R}.',
    '{1}, Sacrifice this artifact, Remove X storage counters from this artifact: Add X mana in any combination of {B} and/or {R}.',
  ])('another shape is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'artifact').abilities).toEqual([]);
  });
});

describe('a line whose engine feature is not listed names it (D-068)', () => {
  const CASES = [
    ['manaCost:removeCountersAnyNumber', SLAG, 'artifact'],
    ['manaProduction:perCounterRemovedCombination', SLAG, 'artifact'],
  ] as const;

  test.each(CASES)('without %s', (ref, text, type) => {
    const missing = withoutFeature(ref, text, type);
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain(ref);
  });

  test('a blocked line leaves the face with no ability (never half-executed)', () => {
    for (const [ref, text, type] of CASES) {
      BLOCKED.clear();
      BLOCKED.add(ref);
      try {
        expect(read(text, type).abilities, `${ref}: ${text}`).toEqual([]);
      } finally {
        BLOCKED.clear();
      }
    }
  });
});
