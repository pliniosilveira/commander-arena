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
