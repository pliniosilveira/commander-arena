// "All creatures able to block ~ do so." (a lure, CR 509.1c) and the near misses the grammar must not read. The engine runs what is lowered in
// packages/engine/test/scenario-xx-lure.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll } from './parser-p5-helpers';

describe('a lure: the lowering', () => {
  test('the sentence is the static restriction mustBeBlockedByAll of the creature itself, beside its other abilities', () => {
    const { abilities, unparsed } = readAll(
      'All creatures able to block ~ do so.\nWhen ~ dies, draw three cards.',
      'creature',
    );
    expect(unparsed).toEqual([]);
    expect(abilities[0]).toEqual({
      kind: 'static',
      static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBeBlockedByAll' },
    });
    expect(abilities).toHaveLength(2);
    expect(abilities[1]?.kind).toBe('triggered');
  });
});

describe('"~ or enchanted creature" (Noble Quarry, CR 702.103b, 303.4b)', () => {
  test('a card that can never be an Aura has no enchanted creature: read and not run', () => {
    expect(
      dropped('All creatures able to block ~ or enchanted creature do so.', 'creature'),
    ).toMatchObject({ reason: 'notRunnable' });
  });

  test.each([
    'All creatures able to block ~ and enchanted creature do so.',
    'All creatures able to block ~ or equipped creature do so.',
    'All creatures able to block enchanted creature or ~ do so.',
  ])('%s is not read', (text) => {
    expect(dropped(text, 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('near misses are not read', () => {
  test.each([
    'All creatures able to block ~ this turn do so.',
    'All creatures able to block target creature do so.',
    'All creatures able to block creatures you control do so.',
    'Each creature able to block ~ does so.',
    'All creatures able to block ~ do so if you control a Wizard.',
    'All creatures able to block ~ do so',
  ])('%s', (text) => {
    const { abilities, unparsed } = read(text, 'creature');
    expect(abilities.some((a) => JSON.stringify(a).includes('mustBeBlockedByAll'))).toBe(false);
    expect(unparsed.length > 0 || abilities.length === 0).toBe(true);
  });
});
