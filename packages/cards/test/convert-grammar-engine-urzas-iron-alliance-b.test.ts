// Urza's Iron Alliance deck, group B: the REAL Oracle text of Hexavus, Tawnos Solemn Survivor, Phyrexian Rebirth and Wreck Hunter (golden.jsonl, taken from the issue) goes through the
// grammar as a card with no override, is defined in an engine scenario and is played through applyAction.
// Pins: CR 118.3 (costs), CR 122.1 (counters), CR 602.2b (activating abilities).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 8 }, () => 'Island');

describe('Hexavus: remove a counter from another creature you control (CR 118.3, 122.1, 602.2b)', () => {
  const HEXAVUS = real('Hexavus');
  const GROW = 3;

  test('is valid, and the cost names another creature the player controls, all counters off one', () => {
    expect(validateCard(HEXAVUS)).toEqual([]);
    const activated = HEXAVUS.faces[0]?.abilities.filter((a) => a.kind === 'activated') ?? [];
    const grow = activated[1];
    if (grow?.kind !== 'activated') throw new Error('no second activated ability');
    expect(grow.cost).toEqual([
      { kind: 'mana', symbols: ['1'] },
      {
        kind: 'removeCounters',
        count: 1,
        fromOne: true,
        among: { types: ['creature'], other: true, controller: 'you' },
      },
    ]);
  });

  const start = (seats = 2) => {
    const b = scenario({ seats })
      .define(HEXAVUS)
      .seat(0)
      .library(...FILLER)
      .battlefield('Island', { count: 2 })
      .battlefield(HEXAVUS.name, { label: 'hex', counters: { '+1/+1': 6 } })
      .battlefield(BEARS, { label: 'bears', counters: { charge: 1 } })
      .battlefield(BEARS, { label: 'plain' });
    for (let seat = 1; seat < seats; seat += 1) {
      b.seat(seat)
        .library(...FILLER)
        .battlefield(BEARS, { label: `theirs${seat}`, counters: { charge: 5 } });
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  for (const seats of [2, 3, 4]) {
    test(`takes the counter off a creature you control and grows Hexavus (${seats} seats)`, () => {
      const g = start(seats);
      g.act(0).activate(HEXAVUS.name, { ability: GROW, pay: true });
      g.passAll();
      g.expect.counters('bears', {});
      g.expect.counters('hex', { '+1/+1': 7 });
      for (let seat = 1; seat < seats; seat += 1) {
        g.expect.counters(`theirs${seat}`, { charge: 5 });
      }
      g.expect.invariants();
    });
  }

  test("Hexavus's own counters cannot pay it (another creature), nor an opponent's", () => {
    const g = scenario({ seats: 2 })
      .define(HEXAVUS)
      .seat(0)
      .library(...FILLER)
      .battlefield('Island', { count: 2 })
      .battlefield(HEXAVUS.name, { label: 'hex', counters: { '+1/+1': 6 } })
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'theirs', counters: { charge: 5 } })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(() => g.act(0).activate(HEXAVUS.name, { ability: GROW, pay: true })).toThrow();
    g.expect.counters('hex', { '+1/+1': 6 });
    g.expect.counters('theirs', { charge: 5 });
  });
});

describe('Tawnos, Solemn Survivor: sacrifice two artifact tokens and exile an artifact or creature card for a copy (CR 111.4, 118.3, 707.9b)', () => {
  const TAWNOS = real('Tawnos, Solemn Survivor');
  const MAKER = parsed(
    'SYNTHETIC Parsed Treasure Maker',
    'Sorcery',
    'Create two Treasure tokens.',
    {
      manaCost: '{R}',
    },
  );
  const RING = 'Sol Ring';
  const COPY = 1;
  const MILL = 0;

  test('is valid, a sorcery-speed ability whose cost sacrifices two artifact tokens and exiles an artifact or creature card', () => {
    expect(validateCard(TAWNOS)).toEqual([]);
    const second = TAWNOS.faces[0]?.abilities.filter((a) => a.kind === 'activated')[COPY];
    if (second?.kind !== 'activated') throw new Error('no second activated ability');
    expect(second.timing).toBe('sorcery');
    expect(second.cost).toContainEqual({
      kind: 'sacrifice',
      what: { token: true, types: ['artifact'] },
      count: 2,
    });
    expect(second.cost).toContainEqual({
      kind: 'exileFromGraveyard',
      filter: { anyOf: [{ types: ['artifact'] }, { types: ['creature'] }] },
      count: 1,
    });
  });

  const start = (seats = 2) => {
    const b = scenario({ seats })
      .define(TAWNOS)
      .define(MAKER)
      .seat(0)
      .library(...FILLER)
      .hand(MAKER.name)
      .pool('RCWUB')
      .battlefield(TAWNOS.name)
      .battlefield(RING, { label: 'ring' })
      .graveyard(BEARS, { label: 'deadBears' })
      .graveyard(RING, { label: 'deadRing' })
      .graveyard('Lightning Bolt', { label: 'bolt' });
    for (let seat = 1; seat < seats; seat += 1) {
      b.seat(seat)
        .library(...FILLER)
        .graveyard(BEARS, { label: `theirs${seat}` });
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  for (const seats of [2, 4]) {
    test(`two Treasure tokens and a creature card from your graveyard make an artifact creature copy of it (${seats} seats)`, () => {
      const g = start(seats);
      g.act(0).cast(MAKER.name, { pay: true });
      g.passAll();
      g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 2 });
      g.act(0).activate(TAWNOS.name, { ability: COPY, pay: true });
      g.expect.pending('chooseCards', 0);
      g.act(0).chooseCards('deadBears');
      g.passAll();
      g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 0 });
      g.expect.zone(BEARS, 'exile', { seat: 0, count: 1 });
      // The copy is a token that is a Grizzly Bears, an artifact in addition to its other types.
      const copies = g.find({ name: BEARS, zone: 'battlefield', seat: 0 });
      expect(copies).toHaveLength(1);
      expect(copies[0]?.token).toMatchObject({ copy: true });
      g.expect.derived(
        { name: BEARS, zone: 'battlefield', seat: 0 },
        { types: ['artifact', 'creature'] },
      );
      g.expect.zone(RING, 'graveyard', { seat: 0, count: 1 });
      g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0, count: 1 });
      for (let seat = 1; seat < seats; seat += 1) {
        g.expect.zone(BEARS, 'graveyard', { seat, count: 1 });
      }
      g.expect.invariants();
    });
  }

  test('an artifact card can be exiled too: the copy of a Sol Ring is still an artifact and taps for mana', () => {
    const g = start();
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
    g.act(0).activate(TAWNOS.name, { ability: COPY, pay: true });
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('deadRing');
    g.passAll();
    g.expect.zone(RING, 'exile', { seat: 0, count: 1 });
    expect(g.find({ name: RING, zone: 'battlefield', seat: 0 })).toHaveLength(2);
  });

  test('a card that is neither an artifact nor a creature cannot pay for the exile cost', () => {
    const g = start();
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
    g.act(0).activate(TAWNOS.name, { ability: COPY, pay: true });
    // Only the Bears and the Sol Ring are offered: the Lightning Bolt is neither an artifact nor a creature.
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', purpose: 'exile' });
    expect(() => g.act(0).chooseCards('bolt')).toThrow();
  });

  test('without two artifact tokens it cannot be activated (an artifact that is not a token does not count)', () => {
    const g = start();
    g.expect.illegal(0, { activate: TAWNOS.name, ability: COPY });
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
  });

  test('only as a sorcery: not with a spell on the stack', () => {
    const g = start();
    g.act(0).cast(MAKER.name, { pay: true });
    g.expect.illegal(0, { activate: TAWNOS.name, ability: COPY });
  });

  test('the first ability still copies an artifact token and mills two', () => {
    const g = start();
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
    g.act(0).activate(TAWNOS.name, { ability: MILL, targets: ['Treasure[0]'], pay: true });
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 3 });
    g.expect.zone('Island', 'graveyard', { seat: 0, count: 2 });
  });
});

describe('Phyrexian Rebirth: destroy all creatures, then an X/X token where X is the number destroyed (CR 701.8, 608.2c, 107.3c)', () => {
  const REBIRTH = real('Phyrexian Rebirth');
  const INDESTRUCTIBLE = 'SYNTHETIC Indestructible 2/2';

  test('is valid: a destroy of all creatures, then a token whose size is what the destroy destroyed', () => {
    expect(validateCard(REBIRTH)).toEqual([]);
    expect(JSON.stringify(REBIRTH.faces[0])).toContain('"thisWay"');
    expect(JSON.stringify(REBIRTH.faces[0])).toContain('"destroyed"');
  });

  const start = (seats: number, mine: number, theirs: number, extra: string[] = []) => {
    const b = scenario({ seats })
      .define(REBIRTH)
      .seat(0)
      .library(...FILLER)
      .hand(REBIRTH.name)
      .battlefield('Plains', { count: 6 });
    for (let n = 0; n < mine; n += 1) b.battlefield(BEARS);
    if (extra.length > 0) b.battlefield(...extra);
    for (let seat = 1; seat < seats; seat += 1) {
      b.seat(seat).library(...FILLER);
      for (let n = 0; n < theirs; n += 1) b.battlefield(BEARS);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  for (const seats of [2, 3, 4]) {
    test(`X counts every creature destroyed, whoever controlled it (${seats} seats)`, () => {
      const g = start(seats, 2, 1);
      g.act(0).cast(REBIRTH.name, { pay: true });
      g.passAll();
      g.expect.zone(BEARS, 'battlefield', { count: 0 });
      const horror = g.find({ name: 'Phyrexian Horror', zone: 'battlefield', seat: 0 });
      expect(horror).toHaveLength(1);
      g.expect.pt('Phyrexian Horror', 2 + (seats - 1), 2 + (seats - 1));
      g.expect.derived('Phyrexian Horror', {
        types: ['artifact', 'creature'],
        subtypes: ['Phyrexian', 'Horror'],
        colors: [],
      });
      g.expect.invariants();
    });
  }

  test('a creature that is not destroyed (indestructible) is not counted, and the token is not destroyed itself', () => {
    const g = start(2, 1, 1, [INDESTRUCTIBLE]);
    g.act(0).cast(REBIRTH.name, { pay: true });
    g.passAll();
    g.expect.zone(INDESTRUCTIBLE, 'battlefield', { seat: 0, count: 1 });
    g.expect.pt('Phyrexian Horror', 2, 2);
  });

  test('with no creature at all the token is 0/0 and dies', () => {
    const g = start(2, 0, 0);
    g.act(0).cast(REBIRTH.name, { pay: true });
    g.passAll();
    g.expect.zone('Phyrexian Horror', 'battlefield', { count: 0 });
  });
});

describe('Wreck Hunter: a tapped Powerstone for each nonland card put into the chosen graveyard from the battlefield this turn (CR 700.4, 111.10, 106.6)', () => {
  const HUNTER = real('Wreck Hunter');
  const BOLT = 'Lightning Bolt';

  test('is valid and has flash', () => {
    expect(validateCard(HUNTER)).toEqual([]);
    expect(JSON.stringify(HUNTER.faces[0])).toContain('flash');
  });

  // Seat 0 bolts seat-1 creatures so they reach the graveyard from the battlefield this turn; one Bears was already there.
  const start = (seats: number, bolts: number) => {
    const b = scenario({ seats })
      .define(HUNTER)
      .seat(0)
      .library(...FILLER)
      .hand(HUNTER.name)
      .hand(...Array.from({ length: bolts }, () => BOLT))
      .battlefield('Swamp', { count: 2 })
      .battlefield('Mountain', { count: Math.max(bolts, 1) });
    for (let seat = 1; seat < seats; seat += 1) {
      b.seat(seat)
        .library(...FILLER)
        .graveyard(BEARS);
      for (let n = 0; n < bolts; n += 1) b.battlefield(BEARS, { label: `v${seat}_${n}` });
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  for (const seats of [2, 3, 4]) {
    test(`counts only the cards that went there from the battlefield this turn (${seats} seats)`, () => {
      const g = start(seats, 2);
      g.act(0).cast(`${BOLT}[0]`, { targets: ['v1_0'], pay: true });
      g.passAll();
      g.act(0).cast(`${BOLT}[0]`, { targets: ['v1_1'], pay: true });
      g.passAll();
      g.act(0).cast(HUNTER.name, { pay: true });
      g.passAll();
      g.act(0).chooseTargets({ player: 1 });
      g.passAll();
      const stones = g.find({ name: 'Powerstone', zone: 'battlefield', seat: 0 });
      expect(stones).toHaveLength(2);
      for (const n of [0, 1]) g.expect.tapped(`Powerstone[${n}]`, true);
      g.expect.invariants();
    });
  }

  test('a graveyard that got nothing from the battlefield this turn gives no token', () => {
    const g = start(2, 1);
    g.act(0).cast(`${BOLT}[0]`, { targets: ['v1_0'], pay: true });
    g.passAll();
    g.act(0).cast(HUNTER.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 0 });
    g.passAll();
    g.expect.zone('Powerstone', 'battlefield', { count: 0 });
  });
});
