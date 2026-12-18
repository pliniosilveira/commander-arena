// The cards of the Built from Scratch precon (issue 211) the engine learned to run: the REAL Oracle text from the golden corpus, run through `applyAction` with the scenario
// DSL, with three seats where the card speaks of players. Pins: CR 120.3 (damage), CR 608.2c and 101.4 (each player in turn order), CR 601.2f (the total cost of an
// activated ability), CR 111.4 and 704.5j (a named legendary token and the legend rule).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const real = (name: string): CardDefinition => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
};

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const mountains = (n: number) => Array.from({ length: n }, () => 'Mountain');

describe('Incite Rebellion', () => {
  const INCITE = real('Incite Rebellion');

  test('each player, the caster too, and each of their creatures is dealt the number of creatures that player controls', () => {
    const b = scenario({ seats: 3 }).define(INCITE);
    b.seat(0)
      .hand(INCITE.name)
      .battlefield(...mountains(6), 'SYNTHETIC Vanilla 3/3')
      .library(...FILLER);
    b.seat(1)
      .battlefield('Grizzly Bears', 'Grizzly Bears', 'SYNTHETIC Vanilla 5/5')
      .library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).cast(INCITE.name, { pay: true });
    g.passAll();
    // Seat 0 controls one creature: 1 damage to the player and to its 3/3, which lives.
    g.expect.life(0, 39);
    g.expect.damage('SYNTHETIC Vanilla 3/3', 1);
    // Seat 1 controls three: 3 damage to the player and to each creature; the 2/2s die, the 5/5 lives.
    g.expect.life(1, 37);
    g.expect.zone('Grizzly Bears', 'graveyard');
    g.expect.damage('SYNTHETIC Vanilla 5/5', 3);
    // Seat 2 controls none: no damage.
    g.expect.life(2, 40);
    g.expect.invariants();
  });
});

describe('Tuktuk the Explorer', () => {
  const TUKTUK = real('Tuktuk the Explorer');

  test('when it dies, its controller creates Tuktuk the Returned, a legendary 5/5 artifact creature that the legend rule does not touch', () => {
    const b = scenario({ seats: 3 }).define(TUKTUK);
    b.seat(0)
      .battlefield(TUKTUK.name, 'Mountain')
      .hand('Lightning Bolt')
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).cast('Lightning Bolt', { pay: true, targets: [TUKTUK.name] });
    g.passAll();
    g.expect.zone(TUKTUK.name, 'graveyard');
    // The dies trigger.
    g.passAll();
    g.expect.zone('Tuktuk the Returned', 'battlefield');
    g.expect.pt('Tuktuk the Returned', 5, 5);
    g.expect.invariants();
  });
});

describe("Loreseeker's Stone", () => {
  const STONE = real("Loreseeker's Stone");

  test('{3}, {T}: draw three cards, {1} more for each card in hand', () => {
    const b = scenario({ seats: 3 }).define(STONE);
    b.seat(0)
      .battlefield(STONE.name, ...mountains(5))
      .hand('Grizzly Bears', 'Grizzly Bears')
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).activate(STONE.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 5);
    g.expect.invariants();
  });

  test('with two cards in hand, four lands do not pay for it', () => {
    const b = scenario({ seats: 3 }).define(STONE);
    b.seat(0)
      .battlefield(STONE.name, ...mountains(4))
      .hand('Grizzly Bears', 'Grizzly Bears')
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    expect(
      g.legalActions(0).some((a) => a.kind === 'activate' && a.object === g.id(STONE.name)),
    ).toBe(false);
  });
});

describe('Epochrasite', () => {
  const EPOCHRASITE = real('Epochrasite');

  test('cast from the hand it is a 1/1; when it dies it is exiled with three time counters and suspend, and comes back cast from exile with three +1/+1 counters', () => {
    const g = scenario()
      .define(EPOCHRASITE)
      .seat(0)
      .hand(EPOCHRASITE.name, 'Lightning Bolt')
      .battlefield(...mountains(5))
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(EPOCHRASITE.name, { pay: true });
    g.passAll();
    g.expect.pt(EPOCHRASITE.name, 1, 1);
    g.expect.counters(EPOCHRASITE.name, {});
    g.act(0).cast('Lightning Bolt', { pay: true, targets: [EPOCHRASITE.name] });
    g.passAll();
    // The dies trigger.
    g.passAll();
    const exiled = g.find({ name: EPOCHRASITE.name, zone: 'exile' });
    expect(exiled).toHaveLength(1);
    expect(exiled[0]?.counters.time).toBe(3);
    for (let i = 0; i < 3; i += 1) {
      g.advanceTo('upkeep', { turn: 'next' });
      g.advanceTo('upkeep', { turn: 'next' });
      g.pass();
      g.pass();
    }
    // The last counter came off: its owner may cast it without paying its mana cost, from exile.
    g.pass();
    g.pass();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.pass();
    g.pass();
    g.expect.zone(EPOCHRASITE.name, 'battlefield', { seat: 0 });
    g.expect.counters(EPOCHRASITE.name, { '+1/+1': 3 });
    g.expect.pt(EPOCHRASITE.name, 4, 4);
    g.expect.invariants();
  });
});

describe('Goblin Welder', () => {
  const WELDER = real('Goblin Welder');

  test("swaps an opponent's artifact for an artifact card of their graveyard, under their control (three seats)", () => {
    const b = scenario({ seats: 3 }).define(WELDER);
    b.seat(0)
      .battlefield(WELDER.name)
      .library(...FILLER);
    b.seat(1)
      .battlefield('Sol Ring')
      .library(...FILLER);
    b.seat(2)
      .graveyard('SYNTHETIC Trinket 1')
      .library(...FILLER);
    b.seat(1).graveyard('SYNTHETIC Trinket 2');
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).activate(WELDER.name, { targets: ['Sol Ring', 'SYNTHETIC Trinket 2'] });
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    g.expect.zone('SYNTHETIC Trinket 2', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});

describe('Impact Resonance', () => {
  const IMPACT = real('Impact Resonance');

  test('X is the most damage one source dealt one permanent or player this turn, divided among target creatures', () => {
    const b = scenario({ seats: 3 }).define(IMPACT);
    b.seat(0)
      .hand(IMPACT.name, 'Lightning Bolt')
      .battlefield(...mountains(3))
      .library(...FILLER);
    b.seat(1)
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield('SYNTHETIC Vanilla 5/5', { label: 'big' })
      .library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).cast('Lightning Bolt', { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.act(0).cast(IMPACT.name, { pay: true, targets: ['bears', 'big'], divide: [2, 1] });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard');
    g.expect.damage('big', 1);
    g.expect.invariants();
  });
});

describe('Bitter Feud', () => {
  const FEUD = real('Bitter Feud');

  test('a source of one chosen player deals double damage to the other', () => {
    const b = scenario({ seats: 3 }).define(FEUD);
    b.seat(0)
      .hand(FEUD.name)
      .battlefield(...mountains(5))
      .library(...FILLER);
    b.seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).cast(FEUD.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:0+seat:1');
    // Seat 1's Bolt to seat 0, the other chosen player: 6.
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 34);
    g.expect.invariants();
  });
});

describe('Volcanic Offering', () => {
  const OFFERING = real('Volcanic Offering');

  test("the caster chooses a land and a creature; opponents the caster names choose the other two, among what the caster doesn't control", () => {
    const b = scenario({ seats: 3 }).define(OFFERING);
    b.seat(0)
      .hand(OFFERING.name)
      .battlefield(...mountains(5), 'Grizzly Bears')
      .library(...FILLER);
    b.seat(1)
      .battlefield('Command Tower', { label: 'tower1' })
      .battlefield('SYNTHETIC Vanilla 5/5', { label: 'big1' })
      .library(...FILLER);
    b.seat(2)
      .battlefield('Command Tower', { label: 'tower2' })
      .battlefield('SYNTHETIC Vanilla 3/3', { label: 'mid2' })
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).cast(OFFERING.name, { targets: ['tower1', 'big1'] });
    // The land slot of an opponent's choice: the caster names seat 2, who chooses.
    g.act(0).chooseOption('seat:2');
    g.act(2).chooseTargets('tower2');
    // The creature slot: the caster names seat 1, who chooses seat 2's creature.
    g.act(0).chooseOption('seat:1');
    g.act(1).chooseTargets('mid2');
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone('Command Tower', 'graveyard', { seat: 1 });
    g.expect.zone('Command Tower', 'graveyard', { seat: 2 });
    g.expect.zone('SYNTHETIC Vanilla 5/5', 'graveyard', { seat: 1 });
    g.expect.zone('SYNTHETIC Vanilla 3/3', 'graveyard', { seat: 2 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});
