// Hate Mirage (issue 156): "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of that creature. Those tokens gain haste.
// Exile them at the beginning of the next end step." The first line is the real Oracle text of the acceptance card of the golden corpus read through the whole pipeline; the others are
// SYNTHETIC siblings and the near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-xx-hate-mirage.test.ts.
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const MIRAGE =
  "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of that creature. Those tokens gain haste. Exile them at the beginning of the next end step.";

const SLOT = {
  id: 't1',
  what: {
    kind: 'object',
    filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
  },
  min: 0,
  max: 2,
} as const;

describe('"For each of those creatures, create a token that\'s a copy of that creature." (CR 707.2, 111.4, 608.2c)', () => {
  test('the real spell: up to two targets, a copy of each, with haste, exiled at the next end step', () => {
    expect(readAll(MIRAGE, 'sorcery').spell).toEqual({
      targets: [SLOT],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'createCopies', objects: { kind: 'target', id: 't1' } },
          {
            kind: 'grantKeyword',
            objects: { kind: 'moved' },
            keyword: { kind: 'haste' },
            duration: 'permanent',
          },
          {
            kind: 'delayedTrigger',
            at: { step: 'endStep', whose: 'each' },
            effect: { kind: 'exile', objects: { kind: 'moved' } },
          },
        ],
      },
    });
  });

  test('the sentence alone makes the copies, with no exception (SYNTHETIC)', () => {
    expect(
      readAll(
        "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of that creature.",
        'sorcery',
      ).spell,
    ).toEqual({
      targets: [SLOT],
      effect: { kind: 'createCopies', objects: { kind: 'target', id: 't1' } },
    });
  });

  test('another target slot of the same kind of sentence (SYNTHETIC)', () => {
    expect(
      readAll(
        "Choose any number of target creatures you don't control. For each of those creatures, create a token that's a copy of that creature.",
        'sorcery',
      ).spell?.effect,
    ).toEqual({ kind: 'createCopies', objects: { kind: 'target', id: 't1' } });
  });

  test.each([
    // an exception the sentence does not name, here or in the exception's own rule
    "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of that creature, except it has flying.",
    // no target sentence before: "those creatures" has nothing to mean
    "For each of those creatures, create a token that's a copy of that creature.",
    // a copy of "it" is not a copy of each
    "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of it.",
    // more is said than the sentence reads
    "Choose up to two target creatures you don't control. For each of those creatures, create a tapped token that's a copy of that creature.",
    "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of that creature and draw a card.",
  ])('another shape is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'sorcery').spell?.effect?.kind).not.toBe('createCopies');
    expect(read(text, 'sorcery').unparsed.length).toBeGreaterThan(0);
  });
});

describe('a line whose engine feature is not listed names it (D-068)', () => {
  const CASES = [['effect:createCopies', MIRAGE, 'sorcery']] as const;

  test.each(CASES)('without %s', (ref, text, type) => {
    const missing = withoutFeature(ref, text, type);
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain(ref);
  });

  test('a blocked line is dropped, never half-executed', () => {
    for (const [ref, text, type] of CASES) {
      BLOCKED.clear();
      BLOCKED.add(ref);
      try {
        expect(read(text, type).spell?.effect?.kind, `${ref}: ${text}`).not.toBe('sequence');
        expect(dropped(text, type).reason).toBe('notRunnable');
      } finally {
        BLOCKED.clear();
      }
    }
  });
});
