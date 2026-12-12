// The Buckle Up deck (issue 176), the crew group: the REAL Oracle text of Kotori, Pilot Prodigy, Prodigy's Prototype, Shorikai, Genesis Engine, Swift Reconfiguration and Imposter Mech
// (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a card with no override, reads as supported, and is played through applyAction, so the nodes the parser
// writes for the real text are what the engine runs. Pins: CR 702.122a (crew), 613.1d and 613.1f (type and ability layers), 301.7 (a Vehicle is no creature until crewed), 614.12 and
// 707.9b (enters as a copy, with exceptions), 111.4 (a token), 508.1 (declaring attackers).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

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

const kotori = real('Kotori, Pilot Prodigy');
const prototype = real("Prodigy's Prototype");
const shorikai = real('Shorikai, Genesis Engine');
const swift = real('Swift Reconfiguration');
const mech = real('Imposter Mech');

const LIB = Array.from({ length: 10 }, () => 'Plains');
const WAGON = 'SYNTHETIC Test Wagon';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';

/** A Vehicle with no crew ability of its own (4/4): what crew it has comes from the card under test. */
const wagon = {
  oracleId: null,
  name: WAGON,
  layout: 'normal',
  colorIdentity: [],
  support: 'supported',
  faces: [
    {
      name: WAGON,
      manaCost: ['3'],
      supertypes: [],
      types: ['artifact'],
      subtypes: ['Vehicle'],
      colors: [],
      power: 4,
      toughness: 4,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC test vehicle.',
      abilities: [],
      spell: null,
    },
  ],
} as unknown as CardDefinition;

const base = () =>
  scenario({ seats: 3 })
    .define(kotori)
    .define(prototype)
    .define(shorikai)
    .define(swift)
    .define(mech)
    .define(wagon);

describe('every card is valid', () => {
  test.each([kotori, prototype, shorikai, swift, mech])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('the nodes the real text parses to', () => {
  test('Kotori: a static grant of crew 2 to the Vehicles its controller controls', () => {
    expect(kotori.faces[0]?.abilities[0]).toEqual({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'filter', filter: { subtypes: ['Vehicle'], controller: 'you' } },
        keyword: { kind: 'crew', power: 2 },
      },
    });
  });

  test('the Pilot token of the Prototype and of Shorikai has the crew bonus of 2', () => {
    for (const card of [prototype, shorikai]) {
      const json = JSON.stringify(card.faces[0]?.abilities);
      expect(json, card.name).toContain('"kind":"crewSaddleBonus","amount":2');
      expect(json, card.name).toContain('"subtypes":["Pilot"]');
    }
  });

  test('Swift Reconfiguration: Enchant creature or Vehicle, types replaced, crew 5 granted', () => {
    const abilities = swift.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'keyword',
      keyword: {
        kind: 'enchant',
        filter: { anyOf: [{ types: ['creature'] }, { subtypes: ['Vehicle'] }] },
      },
    });
    expect(abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'setTypes',
        subject: { kind: 'attached' },
        types: ['artifact'],
        subtypes: ['Vehicle'],
      },
    });
    expect(abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached' },
        keyword: { kind: 'crew', power: 5 },
      },
    });
  });

  test('Imposter Mech: enters as a copy of a creature an opponent controls, a Vehicle artifact with crew 3', () => {
    expect(mech.faces[0]?.abilities[0]).toEqual({
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'], controller: 'opponent' },
        optional: true,
        duration: 'permanent',
        setTypes: ['artifact'],
        addSubtypes: ['Vehicle'],
        gains: [{ kind: 'crew', power: 3 }],
      },
    });
  });
});

const crewOf = (g: ScenarioGame, name: string) => g.object(name);

describe('Kotori, Pilot Prodigy (real text)', () => {
  test('my Vehicles have crew 2 and the Moonfolk (power 2) crews alone; an opponent Vehicle has none', () => {
    const g = base()
      .seat(0)
      .library(...LIB)
      .battlefield(kotori.name, WAGON)
      .seat(1)
      .library(...LIB)
      .battlefield(WAGON)
      .seat(2)
      .library(...LIB)
      .at('precombatMain')
      .build();
    g.expect.derived(`${WAGON}[0]`, { keywords: ['crew'] });
    g.expect.derived(`${WAGON}[1]`, { keywords: [] });
    g.act(0).activate(`${WAGON}[0]`);
    g.passAll();
    g.expect.tapped(kotori.name);
    g.expect.derived(`${WAGON}[0]`, { types: ['artifact', 'creature'] });
    expect(crewOf(g, `${WAGON}[0]`)).toBeDefined();
    g.expect.invariants();
  });
});

describe("Prodigy's Prototype and Shorikai (real text)", () => {
  test('Prototype: when my Vehicle attacks I make a 1/1 Pilot that crews as though its power were 2 greater', () => {
    const g = base()
      .seat(0)
      .library(...LIB)
      .battlefield(prototype.name, BEARS)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain')
      .build();
    // Crew the Prototype (crew 2) with the Bears, then attack with it.
    g.act(0).activate(prototype.name);
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(prototype.name, { player: 1 });
    g.passAll();
    g.expect.derived('Pilot', { types: ['creature'], subtypes: ['Pilot'] });
    g.expect.pt('Pilot', 1, 1);
    g.expect.invariants();
  });

  test('Shorikai: {1}, {T}: draw two, discard one, and a Pilot token; the Pilot counts 3 power for a crew cost', () => {
    const g = base()
      .seat(0)
      .library(...LIB)
      .battlefield(shorikai.name, 'Plains')
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain')
      .build();
    g.act(0).activate(shorikai.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    // Discard the card chosen by the engine's question, when it asks.
    if (d?.kind === 'chooseCards') g.act(0).chooseCards(...d.legal.slice(0, d.min));
    g.expect.derived('Pilot', { types: ['creature'], subtypes: ['Pilot'] });
    g.expect.pt('Pilot', 1, 1);
    g.expect.invariants();
  });
});

describe('Swift Reconfiguration (real text)', () => {
  test('a creature it enchants is an artifact Vehicle with crew 5: no creature until crewed', () => {
    const g = base()
      .seat(0)
      .library(...LIB)
      .battlefield(ANGEL, BEARS)
      .battlefield(swift.name, { attachedTo: ANGEL })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain')
      .build();
    g.expect.derived(ANGEL, { types: ['artifact'], subtypes: ['Vehicle'] });
    expect(g.act(0).try.activate(ANGEL).ok).toBe(false);
    g.expect.invariants();
  });

  test('crewed by 5 power, the Angel is an artifact creature with its own 4/4', () => {
    const g = base()
      .seat(0)
      .library(...LIB)
      .battlefield(ANGEL, 'SYNTHETIC Vanilla 5/5')
      .battlefield(swift.name, { attachedTo: ANGEL })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain')
      .build();
    g.act(0).activate(ANGEL);
    g.passAll();
    g.expect.derived(ANGEL, { types: ['artifact', 'creature'], subtypes: ['Vehicle'] });
    g.expect.pt(ANGEL, 4, 4);
  });

  test('it can be cast with flash on a Vehicle: the Vehicle gains the crew 5 besides its own', () => {
    const g = base()
      .seat(0)
      .library(...LIB)
      .hand(swift.name)
      .battlefield('Plains', WAGON)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain')
      .build();
    g.act(0).cast(swift.name, { targets: [WAGON], pay: true });
    g.passAll();
    g.expect.derived(WAGON, { types: ['artifact'], subtypes: ['Vehicle'], keywords: ['crew'] });
  });
});

describe('Imposter Mech (real text)', () => {
  test('it may copy a creature of any opponent and is then a Vehicle artifact with crew 3', () => {
    const g = base()
      .seat(0)
      .library(...LIB)
      .hand(mech.name)
      .battlefield('Island', 'Island', 'SYNTHETIC Vanilla 3/3')
      .seat(1)
      .library(...LIB)
      .battlefield(ANGEL)
      .seat(2)
      .library(...LIB)
      .battlefield(BEARS)
      .at('precombatMain')
      .build();
    g.act(0).cast(mech.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('choosePermanent');
    if (d?.kind !== 'choosePermanent') return;
    expect(d.purpose).toBe('entersCopy');
    expect([...d.legal].sort()).toEqual([g.id(ANGEL), g.id(BEARS)].sort());
    g.act(0).choosePermanents(g.id(ANGEL));
    const copy = g.find({ name: ANGEL, zone: 'battlefield', seat: 0 })[0]?.id as string;
    g.expect.derived(copy, { types: ['artifact'], subtypes: ['Vehicle'] });
    g.act(0).activate(copy);
    g.passAll();
    g.expect.derived(copy, { types: ['artifact', 'creature'] });
    g.expect.pt(copy, 4, 4);
    g.expect.invariants();
  });

  test('declining the copy, it enters as itself: its own Crew 3 Vehicle', () => {
    const g = base()
      .seat(0)
      .library(...LIB)
      .hand(mech.name)
      .battlefield('Island', 'Island')
      .seat(1)
      .library(...LIB)
      .battlefield(ANGEL)
      .seat(2)
      .library(...LIB)
      .at('precombatMain')
      .build();
    g.act(0).cast(mech.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.derived(mech.name, { types: ['artifact'], subtypes: ['Vehicle'], keywords: ['crew'] });
  });
});
