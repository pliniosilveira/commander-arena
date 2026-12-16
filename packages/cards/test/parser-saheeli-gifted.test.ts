// Saheeli, the Gifted (the Exquisite Invention deck): "The next spell you cast this turn has affinity for artifacts." and "For each artifact you control, create a token that's a copy of it.
// Those tokens gain haste. Exile those tokens at the beginning of the next end step." Read through the whole pipeline as the text of a sorcery (the loyalty costs are read by the
// activated-ability rules); the engine runs what is lowered in convert-grammar-engine-saheeli-gifted.test.ts. The near misses are SYNTHETIC.
import { describe, expect, test } from 'vitest';

import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const AFFINITY = 'The next spell you cast this turn has affinity for artifacts.';
const ULTIMATE =
  "For each artifact you control, create a token that's a copy of it. Those tokens gain haste. Exile those tokens at the beginning of the next end step.";

describe('"The next spell you cast this turn has affinity for artifacts." (CR 702.41a, 601.2f)', () => {
  test('the real line: the next spell of the controller, any spell, costs {1} less for each artifact they control', () => {
    expect(readAll(AFFINITY, 'sorcery').spell?.effect).toEqual({
      kind: 'nextSpellModifier',
      spells: {},
      affinity: { types: ['artifact'] },
    });
  });

  test('a kind of spell and another kind of permanent (SYNTHETIC)', () => {
    expect(
      readAll(
        'The next instant or sorcery spell you cast this turn has affinity for creatures.',
        'sorcery',
      ).spell?.effect,
    ).toEqual({
      kind: 'nextSpellModifier',
      spells: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
      affinity: { types: ['creature'] },
    });
  });

  test.each([
    'The next spell you cast this turn has affinity for planeswalkers.',
    'The next spell you cast has affinity for artifacts.',
    'The next spell an opponent casts this turn has affinity for artifacts.',
    'The next instant spell and the next sorcery spell you cast this turn each have affinity for artifacts.',
    'The next spell you cast this turn has affinity for artifacts and flying.',
  ])('another shape is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'sorcery').spell?.effect?.kind).not.toBe('nextSpellModifier');
    expect(read(text, 'sorcery').unparsed.length).toBeGreaterThan(0);
  });
});

describe('"For each artifact you control, create a token that\'s a copy of it. ..." (CR 707.2, 111.4, 608.2c)', () => {
  test('the real ability: a copy of each artifact of the controller, with haste, exiled at the next end step', () => {
    expect(readAll(ULTIMATE, 'sorcery').spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'createCopies',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['artifact'], controller: 'you' },
          },
        },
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
    });
  });

  test.each([
    "For each artifact an opponent controls, create a token that's a copy of it.",
    "For each artifact, create a token that's a copy of it.",
    "For each artifact you control, create a token that's a copy of it, except it has haste.",
    "For each artifact you control, create a tapped token that's a copy of it.",
    "For each artifact you control, create a token that's a copy of it and draw a card.",
  ])('another shape is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'sorcery').spell?.effect?.kind).not.toBe('createCopies');
    expect(read(text, 'sorcery').unparsed.length).toBeGreaterThan(0);
  });
});

describe('a line whose engine feature is not listed names it (D-068)', () => {
  const CASES = [
    ['ability:nextSpellAffinity', AFFINITY, 'sorcery'],
    ['effect:createCopies', ULTIMATE, 'sorcery'],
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
        expect(dropped(text, type).reason).toBe('notRunnable');
      } finally {
        BLOCKED.clear();
      }
    }
  });
});
