// Mage-Ring Network (Eldrazi Unbound deck, issue 130): "{T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way." The line is the
// real Oracle text of the acceptance card of the golden corpus read through the whole pipeline; the other lines are SYNTHETIC siblings and the near misses the grammar must not read.
// The engine runs what is lowered in packages/engine/test/scenario-xx-remove-counters-mana.test.ts, with SYNTHETIC cards of the same shape.
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const RING =
  '{T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way.';

describe('"Remove any number of storage counters from this land: Add {C} for each storage counter removed this way." (CR 118.3, 122.1, 107.1b, 605.3b)', () => {
  test('the real ability: a mana ability whose cost has a chosen number of counters and whose mana is that many', () => {
    const parsed = readAll(RING, 'land');
    expect(parsed.abilities).toEqual([
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'removeCountersAnyNumber', counter: 'storage' }],
        production: { kind: 'perCounterRemoved', mana: 'C', counter: 'storage' },
      },
    ]);
  });

  test('the whole land: the plain tap, the ability that puts a counter, and this one', () => {
    const parsed = readAll(
      `{T}: Add {C}.\n{1}, {T}: Put a storage counter on this land.\n${RING}`,
      'land',
    );
    expect(parsed.abilities.map((a) => a.kind)).toEqual(['mana', 'activated', 'mana']);
  });

  test('another kind of counter, another color and a plain {T} name what the text says (SYNTHETIC)', () => {
    const vault = readAll(
      '{T}, Remove any number of charge counters from this artifact: Add {G} for each charge counter removed this way.',
      'artifact',
    );
    expect(vault.abilities).toEqual([
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'removeCountersAnyNumber', counter: 'charge' }],
        production: { kind: 'perCounterRemoved', mana: 'G', counter: 'charge' },
      },
    ]);
  });

  test.each([
    // the count names another kind of counter than the cost removes
    '{T}, Remove any number of storage counters from this land: Add {C} for each charge counter removed this way.',
    // the count is all counters, or any other count
    '{T}, Remove any number of storage counters from this land: Add {C} for each counter removed this way.',
    '{T}, Remove any number of storage counters from this land: Add {C}.',
    '{T}, Remove any number of storage counters from this land: Add {C} for each storage counter on this land.',
    // more than one mana symbol, a choice of color
    '{T}, Remove any number of storage counters from this land: Add {C}{C} for each storage counter removed this way.',
    '{T}, Remove any number of storage counters from this land: Add one mana of any color for each storage counter removed this way.',
    // another cost that touches counters, or gives up a permanent
    '{T}, Remove a storage counter, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way.',
    '{T}, Sacrifice this land, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way.',
    // the cost of another number
    '{T}, Remove two storage counters from this land: Add {C} for each storage counter removed this way.',
    '{T}, Remove X storage counters from this land: Add {C} for each storage counter removed this way.',
    '{T}, Remove all storage counters from this land: Add {C} for each storage counter removed this way.',
  ])('another shape is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'land').abilities).toEqual([]);
  });

  test('outside a mana ability the cost is not run (SYNTHETIC)', () => {
    expect(
      read('{T}, Remove any number of storage counters from this land: You gain 1 life.', 'land')
        .abilities,
    ).toEqual([]);
    expect(
      read(
        '{T}, Remove any number of storage counters from this land: Draw a card for each storage counter removed this way.',
        'land',
      ).abilities,
    ).toEqual([]);
  });
});

describe('a line whose engine feature is not listed names it (D-068)', () => {
  const CASES = [
    ['manaCost:removeCountersAnyNumber', RING, 'land'],
    ['manaProduction:perCounterRemoved', RING, 'land'],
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

  test('an unrelated line is not blocked', () => {
    BLOCKED.clear();
    BLOCKED.add('manaCost:removeCountersAnyNumber');
    try {
      expect(dropped(RING, 'land').reason).toBe('notRunnable');
      expect(read('{T}: Add {C}.', 'land').abilities).toHaveLength(1);
    } finally {
      BLOCKED.clear();
    }
  });
});
