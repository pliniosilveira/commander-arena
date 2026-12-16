// Ever After (Symbiotic Swarm, issue 200, group 6): the REAL Oracle text of the card (golden.jsonl, taken from the issue) goes through the grammar as a card with no
// override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs.
// Pins: CR 115.1 (an "up to" target count), CR 608.2b (a target that is no longer legal), CR 110.2a (it enters under the control of the effect's controller), CR 105.3 and
// CR 205.1b (color and creature type added), CR 611.2a (an effect with no duration lasts), CR 608.2n and CR 401.7 (the spell goes to the library instead of the graveyard).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 6 }, () => 'Island');
// A normally colorless creature: the ruling is that it simply becomes black, not black and colorless.
const GOLEM = parsed('SYNTHETIC Parsed Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{3}',
  colors: [],
  power: '3',
  toughness: '3',
});

describe('Ever After: "Return up to two target creature cards from your graveyard to the battlefield. Each of those creatures is a black Zombie in addition to its other colors and types. Put ~ on the bottom of its owner\'s library."', () => {
  const ever = real('Ever After');
  const board = (seats: 2 | 3 = 3) => {
    const b = scenario({ seats })
      .define(ever)
      .define(GOLEM)
      .seat(0)
      .library(...LIBRARY)
      .hand(ever.name)
      .battlefield('Swamp', { count: 6 })
      .battlefield('Llanowar Elves')
      .graveyard(BEARS, GOLEM.name)
      .seat(1)
      .library(...LIBRARY)
      .graveyard(BEARS);
    if (seats === 3) b.seat(2).library(...LIBRARY);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('the card is valid', () => {
    expect(validateCard(ever)).toEqual([]);
  });

  test('the spell has an optional target count of up to two creature cards in your graveyard', () => {
    const spell = ever.faces[0]?.spell;
    expect(spell?.targets).toEqual([
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
        },
        min: 0,
        max: 2,
      },
    ]);
  });

  test.each([2, 3] as const)(
    'with %i seats: both creature cards return under your control as black Zombies, a normally colorless one only black (CR 105.3, 205.1b)',
    (seats) => {
      const g = board(seats);
      g.act(0).cast(ever.name, {
        targets: [
          { name: BEARS, zone: 'graveyard', seat: 0 },
          { name: GOLEM.name, zone: 'graveyard', seat: 0 },
        ],
        pay: true,
      });
      g.passAll();
      g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
      g.expect.zone(GOLEM.name, 'battlefield', { seat: 0, count: 1 });
      g.expect.derived(
        { name: BEARS, zone: 'battlefield' },
        {
          colors: ['G', 'B'],
          subtypes: ['Bear', 'Zombie'],
          types: ['creature'],
        },
      );
      // The ruling: a normally colorless creature card simply becomes black. It is not black and colorless.
      g.expect.derived(
        { name: GOLEM.name, zone: 'battlefield' },
        {
          colors: ['B'],
          subtypes: ['Golem', 'Zombie'],
          types: ['artifact', 'creature'],
        },
      );
      g.expect.invariants();
    },
  );

  test('the effect has no duration: it lasts past the end of the turn (CR 611.2a)', () => {
    const g = board();
    g.act(0).cast(ever.name, {
      targets: [{ name: BEARS, zone: 'graveyard', seat: 0 }],
      pay: true,
    });
    g.passAll();
    g.advanceTo('end');
    g.advanceTo('upkeep');
    g.expect.derived(
      { name: BEARS, zone: 'battlefield' },
      { colors: ['G', 'B'], subtypes: ['Bear', 'Zombie'] },
    );
  });

  test('only the creatures it returned change: a creature already on the battlefield, and a card left in the graveyard, do not', () => {
    const g = board();
    g.act(0).cast(ever.name, {
      targets: [{ name: GOLEM.name, zone: 'graveyard', seat: 0 }],
      pay: true,
    });
    g.passAll();
    g.expect.derived('Llanowar Elves', { colors: ['G'], subtypes: ['Elf', 'Druid'] });
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(GOLEM.name, 'battlefield', { seat: 0, count: 1 });
  });

  test('"from your graveyard": a creature card in an opponent graveyard is not a legal target', () => {
    const g = board();
    expect(() =>
      g.act(0).cast(ever.name, {
        targets: [{ name: BEARS, zone: 'graveyard', seat: 1 }],
        pay: true,
      }),
    ).toThrow();
  });

  test('"up to": a single target, or none at all, is fine, and the spell still goes to the bottom of the library', () => {
    const one = board();
    one.act(0).cast(ever.name, {
      targets: [{ name: BEARS, zone: 'graveyard', seat: 0 }],
      pay: true,
    });
    one.passAll();
    one.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    one.expect.zone(GOLEM.name, 'graveyard', { seat: 0, count: 1 });
    one.expect.zone(ever.name, 'library', { seat: 0, count: 1 });

    const none = board();
    none.act(0).cast(ever.name, { targets: [], pay: true });
    none.passAll();
    none.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    none.expect.zone(GOLEM.name, 'graveyard', { seat: 0, count: 1 });
    none.expect.zone(ever.name, 'library', { seat: 0, count: 1 });
  });

  test('the spell is put on the bottom of its owner library, not into the graveyard (CR 608.2n, 401.7)', () => {
    const g = board();
    g.act(0).cast(ever.name, {
      targets: [
        { name: BEARS, zone: 'graveyard', seat: 0 },
        { name: GOLEM.name, zone: 'graveyard', seat: 0 },
      ],
      pay: true,
    });
    g.passAll();
    g.expect.zone(ever.name, 'graveyard', { count: 0 });
    g.expect.zone(ever.name, 'library', { seat: 0, count: 1 });
    g.expect.librarySize(0, LIBRARY.length + 1);
    // The last card of the library is the bottom (CR 401.4).
    const library = g.state.seats[0]?.library ?? [];
    expect(library.at(-1)).toBe(g.id(ever.name));
    g.expect.invariants();
  });
});

describe('"Each of those creatures / Each of them is a black Zombie in addition to its other colors and types" lowers only after an instruction that put creatures onto the battlefield', () => {
  const sorcery = (text: string) =>
    importCard(
      syntheticCard({
        name: 'SYNTHETIC Parsed Raise',
        manaCost: '{3}{B}',
        typeLine: 'Sorcery',
        oracleText: text,
      }),
      undefined,
      NO_OVERRIDES,
    );

  test.each(['Each of those creatures', 'Each of them'])(
    '"%s" after the return of a target creature card is read',
    (subject) => {
      const imported = sorcery(
        `Return target creature card from your graveyard to the battlefield. ${subject} is a black Zombie in addition to its other colors and types.`,
      );
      expect(imported.support.unparsed).toEqual([]);
      expect(imported.support.status).toBe('supported');
    },
  );

  test('with no instruction before it that put anything onto the battlefield it stays unread, never guessed', () => {
    const imported = sorcery(
      'Draw a card. Each of those creatures is a black Zombie in addition to its other colors and types.',
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
