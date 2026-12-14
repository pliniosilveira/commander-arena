// The Undead Unleashed deck, group 6: "Exile X target creature cards from your graveyard. For each card exiled this way, create a token that's a copy of that card, except it's a 4/4 black
// Zombie." (Hour of Eternity). The real line is the Oracle text of the golden corpus read through the whole pipeline; the others are SYNTHETIC siblings and near misses. The engine runs
// what is lowered in convert-grammar-engine-hour-of-eternity.test.ts.
import { describe, expect, test } from 'vitest';

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { BLOCKED } from './blocked-features';
import { read, readAll, withoutFeature } from './parser-p5-helpers';

const X_CARDS = (types: string[]) => ({
  id: 't1',
  what: { kind: 'object', filter: { zone: 'graveyard', types, controller: 'you' } },
  countX: true,
});
const COPY_EACH = (except: object) => ({
  kind: 'forEachObject',
  objects: { kind: 'moved' },
  effect: {
    kind: 'createToken',
    token: { kind: 'copyOf', object: { kind: 'moved' }, ...except },
    count: 1,
  },
});
const ZOMBIE = {
  setPt: { power: 4, toughness: 4 },
  setColors: ['B'],
  setCreatureTypes: ['Zombie'],
};
const REAL =
  "Exile X target creature cards from your graveyard. For each card exiled this way, create a token that's a copy of that card, except it's a 4/4 black Zombie.";

describe('Hour of Eternity (CR 107.3a, 601.2b-c, 608.2c, 707.9b, 707.9d)', () => {
  test('the real text: X targets exiled, then one copy for each card moved', () => {
    const parsed = readAll(REAL, 'sorcery');
    expect(parsed.spell).toEqual({
      targets: [X_CARDS(['creature'])],
      effect: {
        kind: 'sequence',
        effects: [{ kind: 'exile', objects: { kind: 'target', id: 't1' } }, COPY_EACH(ZOMBIE)],
      },
      x: true,
    });
    expect(parsed.abilities).toEqual([]);
  });

  test('other cards and other exceptions read the same way (SYNTHETIC)', () => {
    const lands = readAll(
      "Exile X target land cards from your graveyard. For each card exiled this way, create a token that's a copy of that card, except it's a 1/1 white Spirit.",
      'sorcery',
    );
    expect(lands.spell).toMatchObject({ targets: [X_CARDS(['land'])], x: true });
    const plain = readAll('Exile X target creature cards from your graveyard.', 'sorcery');
    expect(plain.spell).toEqual({
      targets: [X_CARDS(['creature'])],
      effect: { kind: 'exile', objects: { kind: 'target', id: 't1' } },
      x: true,
    });
  });

  test('the single-card sibling keeps its own reading (SYNTHETIC)', () => {
    const one = readAll(
      "Exile target creature card from your graveyard. For each card exiled this way, create a token that's a copy of that card, except it's a 4/4 black Zombie.",
      'sorcery',
    );
    expect(JSON.stringify(one.spell)).not.toContain('forEachObject');
  });
});

describe('near misses stay unread', () => {
  test.each([
    'Exile X target creature cards from a graveyard.',
    'Exile X target creature cards from your graveyard until end of turn.',
    'Exile X creature cards from your graveyard.',
    'Exile up to X target creature cards from a graveyard.',
    // "that card" of a plural slot that no exile of X targets named.
    "Return X target creature cards from your graveyard to your hand. For each card returned this way, create a token that's a copy of that card, except it's a 4/4 black Zombie.",
    "For each card exiled this way, create a token that's a copy of that card, except it's a 4/4 black Zombie.",
  ])('%s', (text) => {
    const parsed = read(text, 'sorcery');
    expect(parsed.spell ?? null, text).toBeNull();
    expect(parsed.unparsed.length, text).toBeGreaterThan(0);
  });
});

describe('the line names the feature the engine lacks (D-068)', () => {
  test('without effect:forEachObject', () => {
    const missing = withoutFeature('effect:forEachObject', REAL, 'sorcery');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('effect:forEachObject');
  });

  test('a blocked line leaves the face with no spell (never half-executed)', () => {
    BLOCKED.clear();
    BLOCKED.add('effect:forEachObject');
    try {
      expect(read(REAL, 'sorcery').spell ?? null).toBeNull();
    } finally {
      BLOCKED.clear();
    }
  });

  test('the features are declared', () => {
    expect(DECLARED_NEEDS).toContain('effect:forEachObject');
    expect(DECLARED_NEEDS).toContain('selector:moved');
  });
});
