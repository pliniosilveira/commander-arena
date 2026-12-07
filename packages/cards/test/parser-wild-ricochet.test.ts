// Wild Ricochet (issue 156): "You may choose new targets for target instant or sorcery spell. Then copy that spell. You may choose new targets for the copy." Real Oracle text of the
// golden corpus acceptance card, plus SYNTHETIC near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-xx-retarget-target-spell.test.ts.
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const RICOCHET =
  'You may choose new targets for target instant or sorcery spell. Then copy that spell. You may choose new targets for the copy.';
const T1 = { kind: 'target', id: 't1' } as const;

describe('"You may choose new targets for target ... spell. Then copy that spell." (CR 115.7d, 707.10c)', () => {
  test('the real spell: new targets for the spell, then a copy with new targets', () => {
    expect(readAll(RICOCHET, 'instant').spell).toEqual({
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'stack',
              stackKind: 'spell',
              anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
            },
          },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'chooseNewTargets', spell: T1 },
          { kind: 'copySpell', spell: T1, newTargets: 'may' },
        ],
      },
    });
  });

  test.each([
    // no copy, or a copy with no new targets: another card
    'You may choose new targets for target instant or sorcery spell.',
    'You may choose new targets for target instant or sorcery spell. Then copy that spell.',
    // a different target
    'You may choose new targets for target creature. Then copy that spell. You may choose new targets for the copy.',
    // more is said than the sentences read
    'You may choose new targets for target instant or sorcery spell. Then copy that spell. You may choose new targets for the copy and draw a card.',
  ])('another shape is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'instant').spell?.effect?.kind).not.toBe('sequence');
    expect(read(text, 'instant').unparsed.length).toBeGreaterThan(0);
  });
});

describe('a line whose engine feature is not listed names it (D-068)', () => {
  const CASES = [
    ['effect:chooseNewTargets', RICOCHET, 'instant'],
    ['effect:copySpell', RICOCHET, 'instant'],
  ] as const;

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
