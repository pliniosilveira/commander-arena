// The Mystic Intellect deck (issue 204), the protection, base power and toughness and prevention group: the lines of Pristine Angel, Cliffside Rescuer, Mass Diminish and Prismatic Strands
// read through the whole pipeline, and what each lowers to. The first line of each block is the real Oracle text of the acceptance card (the name replaced by ~); the others are SYNTHETIC
// variants and near misses the grammar must not read. The engine runs what is lowered in convert-grammar-engine-mystic-intellect-protection.test.ts.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const NOT_READ = (text: string, type: Parameters<typeof read>[1]) => {
  expect(read(text, type).unparsed, text).toHaveLength(1);
};

const UNTAPPED = { kind: 'thisMatches', filter: { tapped: false } };

describe('Pristine Angel: "As long as ~ is untapped, it has protection from artifacts and from each color." (CR 702.16g, 702.16h, 611.3a)', () => {
  test('two static protections of ~, each while it is untapped', () => {
    expect(
      readAll(
        'As long as ~ is untapped, it has protection from artifacts and from each color.',
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: { kind: 'this' },
          keyword: { kind: 'protection', from: 'cardType', types: ['artifact'] },
        },
        condition: UNTAPPED,
      },
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: { kind: 'this' },
          keyword: { kind: 'protection', from: 'color', colors: ['W', 'U', 'B', 'R', 'G'] },
        },
        condition: UNTAPPED,
      },
    ]);
  });

  test('"it" after a tapped condition, and named colors after the card types (SYNTHETIC)', () => {
    expect(readAll('As long as ~ is tapped, it has flying.', 'creature').abilities).toEqual([
      {
        kind: 'static',
        static: { kind: 'grantKeyword', subject: { kind: 'this' }, keyword: { kind: 'flying' } },
        condition: { kind: 'thisMatches', filter: { tapped: true } },
      },
    ]);
    expect(
      readAll(
        'As long as ~ is untapped, it has protection from creatures and from red and from blue.',
        'creature',
      ).abilities.map((a) => (a.kind === 'static' ? a.static : null)),
    ).toEqual([
      {
        kind: 'grantKeyword',
        subject: { kind: 'this' },
        keyword: { kind: 'protection', from: 'cardType', types: ['creature'] },
      },
      {
        kind: 'grantKeyword',
        subject: { kind: 'this' },
        keyword: { kind: 'protection', from: 'color', colors: ['R', 'U'] },
      },
    ]);
  });

  test.each([
    "As long as it's untapped, it has flying.",
    'As long as you control your commander, it has protection from artifacts and from each color.',
    'As long as ~ is untapped, it has protection from each color and from artifacts.',
  ])('not read: %s', (text) => NOT_READ(text, 'creature'));
});

describe('Cliffside Rescuer: "... gains protection from each of your opponents until end of turn" (CR 702.16i, 702.16k)', () => {
  test('protection for the target only, from each opponent', () => {
    expect(
      readAll(
        '{T}, Sacrifice ~: Target permanent you control gains protection from each of your opponents until end of turn.',
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }, { kind: 'sacrifice', what: { kind: 'this' } }],
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', controller: 'you' } },
          },
        ],
        effect: {
          kind: 'grantProtectionFromPlayer',
          objects: { kind: 'target', id: 't1' },
          from: { kind: 'eachOpponent' },
          duration: 'untilEndOfTurn',
        },
      },
    ]);
  });

  test.each([
    'Target permanent you control gains protection from each of your opponents until your next turn.',
    'Creatures you control gain protection from each of your opponents until end of turn.',
    'Target permanent you control gains protection from each of your opponents.',
  ])('not read: %s', (text) => NOT_READ(text, 'instant'));
});

describe('Mass Diminish: "Until your next turn, creatures target player controls have base power and toughness 1/1." (CR 613.4b, 611.2c, 500.1)', () => {
  test('a layer 7b setting of the group of the target player until my next turn', () => {
    expect(
      readAll(
        'Until your next turn, creatures target player controls have base power and toughness 1/1.',
        'sorcery',
      ).spell,
    ).toEqual({
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'setPt',
        objects: {
          kind: 'each',
          filter: {
            zone: 'battlefield',
            types: ['creature'],
            controlledBy: { kind: 'target', id: 't1' },
          },
        },
        power: 1,
        toughness: 1,
        duration: 'untilYourNextTurn',
      },
    });
  });

  test.each([
    'Until your next turn, creatures target player controls have base power and toughness 1/1 and lose all abilities.',
    'Until your next turn, creatures target player controls have base power and toughness +1/+1.',
    'Until the end of your next turn, creatures target player controls have base power and toughness 1/1.',
  ])('not read: %s', (text) => NOT_READ(text, 'sorcery'));
});

describe('Prismatic Strands: "Prevent all damage that sources of the color of your choice would deal this turn." (CR 608.2d, 615.1, 611.2c)', () => {
  test('a color chosen as it resolves, then a shield for the sources of that color', () => {
    expect(
      readAll(
        'Prevent all damage that sources of the color of your choice would deal this turn.',
        'instant',
      ).spell,
    ).toEqual({
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'chooseColor' },
          {
            kind: 'preventDamage',
            scope: 'all',
            amount: 'all',
            duration: 'untilEndOfTurn',
            to: { kind: 'any' },
            byFilter: { chosenColor: true },
          },
        ],
      },
    });
  });

  test.each([
    'Prevent all damage that sources of the color of your choice would deal.',
    'Prevent the next 3 damage that sources of the color of your choice would deal this turn.',
    'Prevent all damage that a source of your choice would deal this turn.',
  ])('not read: %s', (text) => NOT_READ(text, 'instant'));
});
