// The Undead Unleashed deck, group 9: "At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, ~ becomes a
// copy of that card, except it has this ability." (Shadow Kin). The line is the real Oracle text of the golden corpus, read through the whole pipeline; the other lines are SYNTHETIC siblings
// and the near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-undead-unleashed-e-copy.test.ts and
// packages/cards/test/convert-grammar-engine-undead-unleashed-e.test.ts.
import { describe, expect, test } from 'vitest';

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const EACH_MILLS = { kind: 'mill', player: { kind: 'eachPlayer' }, count: 3 };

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

/** "~ becomes a copy of that card, except it has this ability": this permanent, the card the exile moved, for good, keeping the resolving ability. */
const COPY = {
  kind: 'becomeCopy',
  objects: { kind: 'this' },
  of: { kind: 'moved' },
  duration: 'permanent',
  withThisAbility: true,
};

const SHADOW_KIN =
  'At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, ~ becomes a copy of that card, except it has this ability.';

describe('the real line', () => {
  test('Shadow Kin: mill, none or one creature card into exile, then ~ becomes a copy of it, for good, with this ability', () => {
    const parsed = readAll(SHADOW_KIN, 'creature', ['Shapeshifter']);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            EACH_MILLS,
            exile({ types: ['creature'] }, { optional: true }),
            { kind: 'conditional', condition: { kind: 'didPrevious' }, effect: COPY },
          ],
        },
      },
    ]);
  });
});

describe('siblings', () => {
  test.each([
    ['them', 'among them'],
    ['those cards', 'among those cards'],
    ['the milled cards', 'among the milled cards'],
  ])('"from %s" and "that creature card"', (_, among) => {
    const parsed = readAll(
      `At the beginning of your upkeep, each player mills three cards. You may exile a creature card from ${among}. If you do, ~ becomes a copy of that creature card, except it has this ability.`,
      'creature',
    );
    expect(parsed.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          EACH_MILLS,
          exile({ types: ['creature'] }, { optional: true }),
          { kind: 'conditional', condition: { kind: 'didPrevious' }, effect: COPY },
        ],
      },
    });
  });

  test('your own mill', () => {
    const parsed = readAll(
      'At the beginning of your end step, mill three cards. You may exile a creature card from among them. If you do, ~ becomes a copy of that card, except it has this ability.',
      'creature',
    );
    expect(parsed.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'mill', player: { kind: 'you' }, count: 3 },
          exile({ types: ['creature'] }, { optional: true }),
          { kind: 'conditional', condition: { kind: 'didPrevious' }, effect: COPY },
        ],
      },
    });
  });
});

describe('near misses stay unread', () => {
  test.each([
    // "That card" names nothing the text exiled.
    'At the beginning of your upkeep, each player mills three cards. If you do, ~ becomes a copy of that card, except it has this ability.',
    'At the beginning of your upkeep, each player mills three cards. ~ becomes a copy of that card, except it has this ability.',
    'At the beginning of your upkeep, draw a card. If you do, ~ becomes a copy of that card, except it has this ability.',
    // Several cards exiled: "that card" is not one.
    'At the beginning of your upkeep, each player mills three cards. Exile up to two creature cards put into graveyards this way. ~ becomes a copy of that card, except it has this ability.',
    // Another exception, a duration, another object.
    'At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among them. If you do, ~ becomes a copy of that card, except its name is ~ and it has this ability.',
    'At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among them. If you do, ~ becomes a copy of that card until end of turn, except it has this ability.',
    'At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among them. If you do, ~ becomes a copy of that card.',
    'At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among them. If you do, ~ becomes a copy of that card, except it has flying.',
    'At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among them. If you do, target creature becomes a copy of that card, except it has this ability.',
  ])('%s', (text) => {
    const parsed = read(text, 'creature', ['Shapeshifter']);
    expect(parsed.abilities, text).toEqual([]);
    expect(parsed.unparsed.length, text).toBeGreaterThan(0);
  });

  test('a spell has no ability to keep: dropped as a whole', () => {
    const text =
      'Each player mills three cards. You may exile a creature card from among them. If you do, ~ becomes a copy of that card, except it has this ability.';
    expect(read(text, 'sorcery').spell ?? null).toBeNull();
    expect(dropped(text, 'sorcery').closestRule).toBe(
      'effect.becomes-copy-of-that-card-keeping-this-ability',
    );
  });
});

describe('the line names the feature the engine lacks (D-068)', () => {
  test.each(['effect:becomeCopy', 'selector:moved', 'ability:chooseAmongMovedExile'])(
    'without %s',
    (ref) => {
      const missing = withoutFeature(ref, SHADOW_KIN, 'creature');
      expect(missing).toMatchObject({ reason: 'notRunnable' });
      expect(missing.needs).toContain(ref);
    },
  );

  test('a blocked line leaves the face with no ability (never half-executed)', () => {
    BLOCKED.clear();
    BLOCKED.add('effect:becomeCopy');
    try {
      expect(read(SHADOW_KIN, 'creature', ['Shapeshifter']).abilities).toEqual([]);
    } finally {
      BLOCKED.clear();
    }
  });

  test('the features are declared', () => {
    expect(DECLARED_NEEDS).toContain('effect:becomeCopy');
    expect(DECLARED_NEEDS).toContain('selector:moved');
  });
});
