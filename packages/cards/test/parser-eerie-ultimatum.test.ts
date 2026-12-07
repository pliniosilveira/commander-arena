// Issue 140 (20 Ways to Win): Eerie Ultimatum, read through the whole pipeline: "Return any number of permanent cards with different names from your graveyard to the battlefield." The line
// is the real Oracle text; the near misses are what the grammar must not read. The engine runs what is lowered in convert-grammar-engine-eerie-ultimatum.test.ts (CR 608.2d, 201.2b, 110.2a).
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const LINE =
  'Return any number of permanent cards with different names from your graveyard to the battlefield.';

describe('Eerie Ultimatum', () => {
  test('the real line reads completely, as a move of any number of permanent cards with different names', () => {
    const parsed = readAll(LINE, 'sorcery');
    expect(parsed.spell?.effect).toMatchObject({
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'graveyard', controller: 'you' },
        anyNumber: true,
        optional: true,
        differentNames: true,
      },
      to: 'battlefield',
      controller: 'you',
    });
  });
});

describe('near misses are not read (never guessed)', () => {
  test.each([
    'Return any number of permanent cards from your graveyard to the battlefield.',
    'Return any number of creature cards with different names from your graveyard to the battlefield.',
    'Return up to two permanent cards with different names from your graveyard to the battlefield.',
    'Return any number of target permanent cards with different names from your graveyard to the battlefield.',
    'Return any number of permanent cards with different names from your graveyard to your hand.',
    'Return any number of permanent cards with different names from your graveyard to the battlefield tapped.',
  ])('%s', (line) => {
    expect(read(line, 'sorcery').unparsed).not.toEqual([]);
  });
});

describe('the line names the feature the engine lacks (D-068)', () => {
  test('without ability:chooseDifferentNames', () => {
    const missing = withoutFeature('ability:chooseDifferentNames', LINE, 'sorcery');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('ability:chooseDifferentNames');
  });

  test('a blocked line leaves the face with no ability (never half-executed)', () => {
    BLOCKED.clear();
    BLOCKED.add('ability:chooseDifferentNames');
    try {
      expect(read(LINE, 'sorcery').spell).toBeNull();
      expect(dropped(LINE, 'sorcery')).toMatchObject({ reason: 'notRunnable' });
    } finally {
      BLOCKED.clear();
    }
  });

  test('the feature is declared', () => {
    expect(DECLARED_NEEDS).toContain('ability:chooseDifferentNames');
  });
});
