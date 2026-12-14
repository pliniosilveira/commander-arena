// The Undead Unleashed deck, groups 7 and 8: "Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X blue Zombie creature token, where X
// is the total power of the cards exiled this way." (Stitcher Geralf) and "Each player mills three cards. You may exile a creature card from among the cards milled this way." (the first
// half of Shadow Kin's ability). The Geralf line is the real Oracle text of the golden corpus, read through the whole pipeline; the other lines are SYNTHETIC siblings and the near misses
// the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-undead-unleashed-d-milled-exile.test.ts.
import { describe, expect, test } from 'vitest';

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, spellEffect, withoutFeature } from './parser-p5-helpers';

const EACH_MILLS = { kind: 'mill', player: { kind: 'eachPlayer' }, count: 3 };

/** The engine's choice among the cards the mill before it moved, from every graveyard, into exile. */
const exile = (filter: object, extra: object = {}) => ({
  kind: 'moveToZone',
  objects: {
    kind: 'choose',
    filter: { ...filter, zone: 'graveyard', controller: 'you' },
    ...extra,
    fromMoved: true,
    fromAnyGraveyard: true,
  },
  to: 'exile',
});

const ZOMBIE = {
  name: 'Zombie',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['U'],
  power: 0,
  toughness: 0,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
};

const token = (stat: string) => ({
  kind: 'createToken',
  token: { kind: 'custom', definition: ZOMBIE, ptAmount: { kind: 'movedTotal', stat } },
  count: 1,
});

describe('the real line', () => {
  test('Stitcher Geralf: up to two creature cards from any graveyard, then a Zombie as big as their total power', () => {
    const parsed = readAll(
      '{2}{U}, {T}: Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X blue Zombie creature token, where X is the total power of the cards exiled this way.',
      'creature',
      ['Human', 'Wizard'],
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['2', 'U'] }, { kind: 'tap' }],
        effect: {
          kind: 'sequence',
          effects: [
            EACH_MILLS,
            exile({ types: ['creature'] }, { count: 2, optional: true }),
            token('power'),
          ],
        },
      },
    ]);
  });
});

describe('siblings', () => {
  test('"you may exile a creature card from among the cards milled this way" (Shadow Kin, first half): none or one card', () => {
    for (const among of ['the cards milled this way', 'them', 'those cards', 'the milled cards']) {
      expect(
        spellEffect(
          `Each player mills three cards. You may exile a creature card from among ${among}.`,
        ),
        among,
      ).toEqual({
        kind: 'sequence',
        effects: [EACH_MILLS, exile({ types: ['creature'] }, { optional: true })],
      });
    }
  });

  test('in a triggered ability, with the offer the choice itself', () => {
    const parsed = readAll(
      'At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this way.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [EACH_MILLS, exile({ types: ['creature'] }, { optional: true })],
        },
      },
    ]);
  });

  test('without "you may" a single card is exactly one (not optional)', () => {
    expect(
      spellEffect('Each player mills three cards. Exile a creature card from among them.'),
    ).toEqual({
      kind: 'sequence',
      effects: [EACH_MILLS, exile({ types: ['creature'] })],
    });
  });

  test('your own mill, "a land card", "up to three artifact creature cards"', () => {
    expect(
      spellEffect(
        'Mill four cards. Exile up to three artifact creature cards put into graveyards this way.',
      ),
    ).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'mill', player: { kind: 'you' }, count: 4 },
        exile({ types: ['artifact', 'creature'] }, { count: 3, optional: true }),
      ],
    });
  });

  test('the total toughness and the total mana value of the cards exiled this way', () => {
    for (const [words, stat] of [
      ['toughness', 'toughness'],
      ['mana value', 'manaValue'],
    ] as const) {
      const parsed = readAll(
        `{T}: Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X blue Zombie creature token, where X is the total ${words} of the cards exiled this way.`,
        'creature',
      );
      expect(parsed.abilities, words).toEqual([
        {
          kind: 'activated',
          cost: [{ kind: 'tap' }],
          effect: {
            kind: 'sequence',
            effects: [
              EACH_MILLS,
              exile({ types: ['creature'] }, { count: 2, optional: true }),
              token(stat),
            ],
          },
        },
      ]);
    }
  });
});

describe('near misses stay unread', () => {
  test.each([
    // No mill before it: "them" and "put into graveyards this way" name nothing.
    'Exile up to two creature cards put into graveyards this way.',
    'You may exile a creature card from among them.',
    'Draw a card. You may exile a creature card from among them.',
    // A mill that is not the controller's or each player's.
    'Target opponent mills three cards. You may exile a creature card from among them.',
    'Each opponent mills three cards. You may exile a creature card from among them.',
    // Another quantity or phrase.
    'Each player mills three cards. Exile up to one creature card put into a graveyard this way.',
    'Each player mills three cards. Exile two creature cards put into graveyards this way.',
    'Each player mills three cards. Exile any number of creature cards put into graveyards this way.',
    'Each player mills three cards. Exile all creature cards put into graveyards this way.',
    'Each player mills three cards. You may exile up to two creature cards put into graveyards this way.',
    // Another place.
    'Each player mills three cards. You may exile a creature card from among them from your graveyard.',
    'Each player mills three cards. You may exile a creature card from among the cards exiled this way.',
    // The total of something that no exile made.
    'Each player mills three cards. Create an X/X blue Zombie creature token, where X is the total power of the cards exiled this way.',
    'Each player mills three cards. You may exile a creature card from among them. Create an X/X blue Zombie creature token, where X is the total power of the cards milled this way.',
    'Each player mills three cards. You may exile a creature card from among them. Create an X/X blue Zombie creature token, where X is the total power of creatures exiled this way.',
    'Each player mills three cards. You may exile a creature card from among them. Create an X/X blue Zombie creature token, where X is the greatest power among the cards exiled this way.',
  ])('%s', (text) => {
    const parsed = read(text, 'instant');
    expect(parsed.spell ?? null, text).toBeNull();
    expect(parsed.unparsed.length, text).toBeGreaterThan(0);
  });

  test('a dropped line says it was not recognised', () => {
    expect(
      dropped(
        'Each player mills three cards. You may exile a creature card from among them into your hand.',
        'instant',
      ),
    ).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('the line names the feature the engine lacks (D-068)', () => {
  const OFFER = 'Each player mills three cards. You may exile a creature card from among them.';
  const TOTAL =
    'Each player mills three cards. Exile up to two creature cards put into graveyards this way. Create an X/X blue Zombie creature token, where X is the total power of the cards exiled this way.';

  test('without ability:chooseAmongMovedExile', () => {
    const missing = withoutFeature('ability:chooseAmongMovedExile', OFFER, 'instant');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('ability:chooseAmongMovedExile');
  });

  test('without amount:movedTotal', () => {
    const missing = withoutFeature('amount:movedTotal', TOTAL, 'instant');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('amount:movedTotal');
  });

  test('a blocked line leaves the face with no spell (never half-executed)', () => {
    BLOCKED.clear();
    BLOCKED.add('ability:chooseAmongMovedExile');
    try {
      expect(read(OFFER, 'instant').spell ?? null).toBeNull();
    } finally {
      BLOCKED.clear();
    }
  });

  test('the features are declared', () => {
    expect(DECLARED_NEEDS).toContain('ability:chooseAmongMovedExile');
    expect(DECLARED_NEEDS).toContain('amount:movedTotal');
  });
});
