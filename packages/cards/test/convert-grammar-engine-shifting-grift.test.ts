// Shifting Grift (deck support issue 1158): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is
// played through applyAction. "Exchange control of two target creatures" is one target phrase for two targets (CR 115.3: one object can't be chosen twice for one "target"), and the
// engine's `exchangeControl` of that slot: the two permanents swap controllers, or nothing happens when one is no longer a legal target or one player controls both (CR 701.12a,
// 701.12b Exchange). Spree (CR 702.172a, 700.2h): each mode chosen adds its cost.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const grift = real('Shifting Grift');
const eyes = real('Eyes Everywhere');
const LIB = ['Island', 'Island', 'Island', 'Island', 'Island'] as const;

/** The seat that controls the permanent named that `owner` owns, as every player sees it. */
function control(g: ScenarioGame, name: string, owner: 0 | 1 | 2): number | undefined {
  const seats = ([0, 1, 2] as const).filter((s) => s < g.state.seats.length);
  return seats
    .flatMap((s) => g.view(s).battlefield)
    .find((o) => o.name === name && o.owner === owner)?.controller;
}

describe('the card is valid and reads as the engine nodes', () => {
  test('valid, three modes, each one exchangeControl of one slot of two targets', () => {
    expect(validateCard(grift)).toEqual([]);
    const text = JSON.stringify(grift.faces[0]?.spell);
    expect(text).toContain('"exchangeControl"');
    expect(text.match(/"exchangeControl"/g)).toHaveLength(3);
    // CR 115.3: one slot of exactly two targets, no second side.
    expect(text.match(/"min":2,"max":2/g)).toHaveLength(3);
    expect(text).not.toContain('"second"');
  });
});

describe('Shifting Grift (real text)', () => {
  const board = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .define(grift)
      .define(eyes)
      .seat(0)
      .library(...LIB)
      .hand(grift.name, 'Lightning Bolt')
      .battlefield('Island', { count: 5 })
      .battlefield('Mountain')
      .battlefield('Grizzly Bears')
      .battlefield('Sol Ring')
      .seat(1)
      .library(...LIB)
      .battlefield('Giant Spider')
      .battlefield('Llanowar Elves')
      .battlefield('Sol Ring')
      .battlefield(eyes.name);
    if (seats === 3)
      b = b
        .seat(2)
        .library(...LIB)
        .battlefield('Serra Angel');
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('the creature mode ({U}{U} plus {2}): two creatures of two players swap controllers', () => {
    const g = board();
    g.act(0).cast(grift.name).modes(0).targets(['Grizzly Bears', 'Giant Spider']).pay();
    g.passAll();
    expect(control(g, 'Grizzly Bears', 0)).toBe(1);
    expect(control(g, 'Giant Spider', 1)).toBe(0);
    expect(control(g, 'Llanowar Elves', 1)).toBe(1);
    g.expect.zone(grift.name, 'graveyard', { seat: 0 });
    // CR 701.12b: lasts indefinitely, not only this turn.
    g.advanceTo('end');
    g.passAll();
    expect(control(g, 'Giant Spider', 1)).toBe(0);
    g.expect.invariants();
  });

  test('two creatures of one opponent: nothing happens (CR 701.12b)', () => {
    const g = board();
    g.act(0).cast(grift.name).modes(0).targets(['Giant Spider', 'Llanowar Elves']).pay();
    g.passAll();
    expect(control(g, 'Giant Spider', 1)).toBe(1);
    expect(control(g, 'Llanowar Elves', 1)).toBe(1);
    g.expect.invariants();
  });

  test('one target gone before it resolves: no exchange (CR 701.12a, 608.2b)', () => {
    const g = board();
    g.act(0).cast(grift.name).modes(0).targets(['Grizzly Bears', 'Llanowar Elves']).pay();
    g.act(0).cast('Lightning Bolt', { targets: ['Llanowar Elves'], pay: true });
    g.passAll(); // the Bolt resolves
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 1 });
    g.passAll(); // the Grift resolves with one legal target
    expect(control(g, 'Grizzly Bears', 0)).toBe(0);
    g.expect.zone(grift.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('three seats: the creatures of two opponents swap between them', () => {
    const g = board(3);
    g.act(0).cast(grift.name).modes(0).targets(['Giant Spider', 'Serra Angel']).pay();
    g.passAll();
    expect(control(g, 'Giant Spider', 1)).toBe(2);
    expect(control(g, 'Serra Angel', 2)).toBe(1);
    expect(control(g, 'Grizzly Bears', 0)).toBe(0);
    g.expect.invariants();
  });

  test('two modes at once: the creature and the artifact modes ({U}{U} plus {2} plus {1})', () => {
    const g = board();
    g.act(0)
      .cast(grift.name)
      .modes(0, 1)
      .targets([
        'Grizzly Bears',
        'Giant Spider',
        { name: 'Sol Ring', seat: 0 },
        { name: 'Sol Ring', seat: 1 },
      ])
      .pay();
    g.passAll();
    expect(control(g, 'Grizzly Bears', 0)).toBe(1);
    expect(control(g, 'Giant Spider', 1)).toBe(0);
    expect(control(g, 'Sol Ring', 0)).toBe(1);
    expect(control(g, 'Sol Ring', 1)).toBe(0);
    expect(control(g, eyes.name, 1)).toBe(1);
    g.expect.invariants();
  });
});
