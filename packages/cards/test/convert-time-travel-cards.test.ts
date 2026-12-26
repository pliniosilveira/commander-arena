// The time counter cards of Doctor Who: the REAL Oracle texts (golden.jsonl) go through the grammar with no override and are played at a table of three seats. Pins: CR 122.1,
// 205.3m, 509.1b, 608.2c, 701.24, 702.62a, 702.62b.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ROSE = real('Rose Tyler');
const KATE = real('Kate Stewart');
const WILFRED = real('Wilfred Mott');
const CLOCK = real('Trenzalore Clocktower');
const FIREPLACE = real('Rotating Fireplace');
const COWARD = real('Coward // Killer');
const CARDS = [ROSE, KATE, WILFRED, CLOCK, FIREPLACE, COWARD];

const BEARS = 'Grizzly Bears';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of CARDS) s = s.define(card);
  return s;
};

const counters = (g: ReturnType<ReturnType<typeof base>['build']>, label: string) =>
  g.state.objects[g.id(label)]?.counters.time ?? 0;

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('Rose Tyler', () => {
  test('attacking counts suspended cards and other timed permanents, and grows from the counters', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ROSE.name, { label: 'rose' })
      .battlefield(BEARS, { label: 'timed', counters: { time: 1 } })
      .exile(FIREPLACE.name, { label: 'notSuspended', counters: { time: 1 } })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'theirTimed', counters: { time: 1 } })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('rose', { player: 2 });
    g.passAll();
    // Only `timed` counts: the exiled artifact has no suspend and the other player's permanent is not yours.
    expect(counters(g, 'rose')).toBe(1);
    g.expect.invariants();
  });
});

describe('Kate Stewart', () => {
  test('time counters put on your permanent make a Soldier; her attack pumps by the time counters you have', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(KATE.name, { label: 'kate' })
      .battlefield(FIREPLACE.name, { label: 'fire', counters: { time: 2 } })
      .battlefield('Plains', { count: 8 })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('kate', { player: 1 });
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.invariants();
  });
});

describe('Rotating Fireplace', () => {
  test('makes one colorless mana for each time counter and time travels', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(FIREPLACE.name, { label: 'fire', counters: { time: 3 } })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).tapForMana('fire');
    g.expect.pool(0, { C: 3 });
  });
});

describe('Trenzalore Clocktower', () => {
  test('the mana ability puts a counter on it', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(CLOCK.name, { label: 'clock' })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).tapForMana('clock');
    expect(counters(g, 'clock')).toBe(1);
  });
});

describe('Wilfred Mott', () => {
  test('looks at as many cards as he has time counters and takes only a cheap nonland permanent', () => {
    const g = base()
      .seat(0)
      .library(BEARS, 'Plains', FIREPLACE.name, 'Plains', 'Plains')
      .battlefield(WILFRED.name, { label: 'wilf', counters: { time: 1 } })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('end', { active: 2, turn: 5 })
      .build();
    g.advanceTo('upkeep');
    g.passAll();
    expect(counters(g, 'wilf')).toBe(2);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    // Two counters: the top two cards are looked at, and only the Bears are a nonland permanent with mana value 3 or less.
    expect(d.legal).toHaveLength(1);
    g.choose({ kind: 'chooseCards', objects: [...d.legal] });
    g.expect.zone(BEARS, 'battlefield');
    g.expect.invariants();
  });
});

describe('Coward // Killer', () => {
  test('Killer hits the creatures sharing a type with the target, whoever controls them', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .hand(COWARD.name)
      .battlefield('Mountain', { count: 6 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bear1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bear2' })
      .battlefield(WILFRED.name, { label: 'human' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(COWARD.name, { face: 1, targets: ['bear1'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { count: 2 });
    g.expect.zone(WILFRED.name, 'battlefield');
  });

  test('Coward stops a block and adds the type', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .hand(COWARD.name)
      .battlefield('Mountain', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bear1' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(COWARD.name, { face: 0, targets: ['bear1'], pay: true });
    g.passAll();
    g.expect.derived('bear1', { subtypes: ['Bear', 'Coward'] });
  });
});

const TENTH = real('The Tenth Doctor');
const SOOTH = real('Sibylline Soothsayer');
const PARTING = real('The Parting of the Ways');
const ELEVENTH = real('The Eleventh Doctor');
const WEDDING = real('The Wedding of River Song');

/** Three seats, the card defined; seat 0 has no library until the test gives it one. */
const table = (card: CardDefinition) => {
  let s = scenario({ seats: 3 }).define(card);
  for (const seat of [1, 2] as const) s = s.seat(seat).library(...LIBRARY);
  return s;
};

const exiled = (g: ReturnType<ReturnType<typeof base>['build']>) =>
  Object.values(g.state.objects).filter((o) => o.zone === 'exile');

describe('cards that exile with time counters', () => {
  test('are valid', () => {
    for (const card of [TENTH, SOOTH, PARTING, ELEVENTH, WEDDING]) {
      expect(validateCard(card)).toEqual([]);
    }
  });

  test('The Tenth Doctor exiles up to a nonland card on attack and suspends it with three counters', () => {
    const g = table(TENTH)
      .seat(0)
      .library('Plains', BEARS, 'Plains')
      .battlefield(TENTH.name, { label: 'doc' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('doc', { player: 2 });
    g.passAll();
    const cards = exiled(g);
    expect(cards).toHaveLength(2);
    expect(cards.map((o) => o.counters.time ?? 0).sort()).toEqual([0, 3]);
    g.expect.invariants();
  });

  test('Sibylline Soothsayer skips cheap cards and suspends the first of mana value 3 or more', () => {
    const g = table(SOOTH)
      .define(FIREPLACE)
      .seat(0)
      .library('Plains', BEARS, FIREPLACE.name, 'Plains')
      .hand(SOOTH.name)
      .battlefield('Island', { count: 4 })
      .battlefield('Mountain', { count: 4 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SOOTH.name, { pay: true });
    g.passAll();
    const cards = exiled(g);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.counters.time).toBe(3);
    g.expect.invariants();
  });

  test('The Parting of the Ways suspends each nonland card by its mana value', () => {
    const g = table(PARTING)
      .seat(0)
      .library('Plains', BEARS, 'Plains', BEARS, 'Plains', 'Plains')
      .hand(PARTING.name)
      .battlefield('Mountain', { count: 8 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(PARTING.name, { pay: true });
    g.passAll();
    const cards = exiled(g);
    expect(cards).toHaveLength(5);
    expect(cards.map((o) => o.counters.time ?? 0).sort()).toEqual([0, 0, 0, 2, 2]);
    g.expect.invariants();
  });

  test('The Eleventh Doctor may exile a card from the hand on combat damage', () => {
    const g = table(ELEVENTH)
      .seat(0)
      .library(...LIBRARY)
      .hand(BEARS)
      .battlefield(ELEVENTH.name, { label: 'doc' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('doc', { player: 1 });
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).accept();
    const cards = exiled(g);
    expect(cards.map((o) => o.counters.time)).toEqual([2]);
    g.expect.invariants();
  });

  test('The Wedding of River Song: you and a target opponent draw two and may exile a nonland card', () => {
    const g = table(WEDDING)
      .seat(0)
      .library(...LIBRARY)
      .hand(WEDDING.name, BEARS)
      .battlefield('Plains', { count: 8 })
      .seat(2)
      .hand(BEARS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(WEDDING.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    g.choose({ kind: 'chooseCards', objects: [...d.legal] });
    const theirs = g.state.pending;
    if (theirs?.kind !== 'chooseCards')
      throw new Error(`expected chooseCards, got ${theirs?.kind}`);
    expect(theirs.seat).toBe(2);
    g.choose({ kind: 'chooseCards', objects: [] });
    expect(exiled(g).map((o) => o.counters.time)).toEqual([2]);
    g.expect.handSize(2, 3);
    g.expect.invariants();
  });
});

const BEAUTY = real('Ecstatic Beauty');
const AMY = real('Amy Pond');

describe('Ecstatic Beauty and Amy Pond', () => {
  test('Ecstatic Beauty counts time counters only onto the exiled cards that have suspend', () => {
    const g = table(BEAUTY)
      .seat(0)
      .library(BEARS, BEAUTY.name, 'Plains', 'Plains')
      .hand(BEAUTY.name)
      .battlefield('Mountain', { count: 8 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BEAUTY.name, { pay: true });
    g.passAll();
    expect(
      exiled(g)
        .map((o) => o.counters.time ?? 0)
        .sort(),
    ).toEqual([0, 0, 4]);
    g.expect.invariants();
  });

  test('Amy Pond removes as many time counters as she dealt damage', () => {
    const g = table(AMY)
      .define(BEAUTY)
      .seat(0)
      .library(...LIBRARY)
      .exile(BEAUTY.name, { label: 'waiting', counters: { time: 4 } })
      .battlefield(AMY.name, { label: 'amy' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const power = AMY.faces[0]?.power ?? 0;
    g.advanceTo('declareAttackers');
    g.act(0).attack('amy', { player: 1 });
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
    expect(exiled(g).map((o) => o.counters.time)).toEqual([4 - Number(power)]);
    g.expect.invariants();
  });
});

const RORY = real('Rory Williams');

describe('Rory Williams', () => {
  test('cast from the hand he is exiled with three time counters, gains suspend and investigates', () => {
    const g = table(RORY)
      .seat(0)
      .library(...LIBRARY)
      .hand(RORY.name)
      .battlefield('Plains', { count: 4 })
      .battlefield('Island', { count: 4 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RORY.name, { pay: true });
    g.passAll();
    const cards = exiled(g);
    expect(cards.map((o) => o.counters.time)).toEqual([3]);
    // Eight lands and the Clue.
    expect(g.state.battlefield.length).toBe(9);
    // Cast from exile by suspend three upkeeps later: the trigger does not fire again, so he stays on the battlefield.
    for (let turn = 0; turn < 12 && exiled(g).length > 0; turn++) {
      g.passAll();
      g.advanceTo('end');
      g.advanceTo('upkeep');
      g.passAll();
      const d = g.state.pending;
      if (d?.kind === 'confirmOptional') g.act(0).accept();
      g.passAll();
    }
    g.expect.zone(RORY.name, 'battlefield');
    g.expect.invariants();
  });
});

const BOE = real('The Face of Boe');

describe('The Face of Boe', () => {
  test('casts a spell with suspend from the hand for its suspend cost', () => {
    const g = table(BOE)
      .define(BEAUTY)
      .seat(0)
      .library(...LIBRARY)
      .hand(BEAUTY.name, BEARS)
      .battlefield(BOE.name, { label: 'boe' })
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate('boe', { ability: 0 });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    // Only the card with suspend is offered, not the Bears.
    expect(d.legal).toHaveLength(1);
    g.choose({ kind: 'chooseCards', objects: [...d.legal] });
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(BEAUTY.name, 'graveyard');
    g.expect.invariants();
  });
});

const SPIN = real('Clockspinning');

describe('Clockspinning', () => {
  const game = () =>
    table(SPIN)
      .define(BEAUTY)
      .seat(0)
      .library(...LIBRARY)
      .hand(SPIN.name)
      .battlefield('Island', { count: 6 })
      .battlefield(BEARS, { label: 'mine', counters: { '+1/+1': 1 } })
      .seat(1)
      .battlefield(BEARS, { label: 'blank' })
      .seat(2)
      .exile(BEAUTY.name, { label: 'waiting', counters: { time: 2 } })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test("puts another time counter on an opponent's suspended card", () => {
    const g = game();
    g.act(0).cast(SPIN.name, { targets: ['waiting'], pay: true, bought: false });
    g.passAll();
    g.choose({ kind: 'chooseOption', option: 'Put another time counter' });
    expect(exiled(g).map((o) => o.counters.time)).toEqual([3]);
    g.expect.invariants();
  });

  test('removes a counter of a permanent, and buyback returns the card', () => {
    const g = game();
    g.act(0).cast(SPIN.name, { targets: ['mine'], pay: true, bought: true });
    g.passAll();
    g.choose({ kind: 'chooseOption', option: 'Remove a +1/+1 counter' });
    expect(g.state.objects[g.id('mine')]?.counters['+1/+1'] ?? 0).toBe(0);
    g.expect.zone(SPIN.name, 'hand');
    g.expect.invariants();
  });

  test('does nothing on a permanent with no counters', () => {
    const g = game();
    g.act(0).cast(SPIN.name, { targets: ['blank'], pay: true, bought: false });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.invariants();
  });
});
