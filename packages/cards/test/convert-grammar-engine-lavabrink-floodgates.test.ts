// Lavabrink Floodgates: the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction
// at three seats. "At the beginning of each player's upkeep, that player may put a doom counter on this artifact or remove a doom counter from it. Then if it has three or more doom counters
// on it, sacrifice this artifact. When you do, it deals 6 damage to each creature."
// Pins: CR 122.1 (counters), CR 608.2d (the player the trigger is about makes the choice, and may choose neither), CR 603.12 and 701.21a (the reflexive ability is created by the sacrifice
// this resolution did, not by a counter put some other way), CR 120.3 (damage), CR 603.2 (the trigger of each player's upkeep).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const FLOODGATES = real('Lavabrink Floodgates');
const F = FLOODGATES.name;
const WALL = parsed('SYNTHETIC Tall Wall', 'Creature — Wall', '', { power: '0', toughness: '7' });
const BEARS = 'Grizzly Bears';
const PUT = 'Put a doom counter on it';
const REMOVE = 'Remove a doom counter from it';
const NOTHING = 'Do nothing';
const FILLER = Array.from({ length: 8 }, () => 'Plains');

test('the card is valid: an optional choice of the player of the trigger, then a conditional sacrifice with a reflexive ability inside it', () => {
  expect(validateCard(FLOODGATES)).toEqual([]);
  const trigger = FLOODGATES.faces[0]?.abilities.find((a) => a.kind === 'triggered');
  expect(trigger).toMatchObject({ kind: 'triggered', trigger: { kind: 'upkeep', whose: 'each' } });
  const text = JSON.stringify(trigger);
  expect(text).toContain('"chooser":{"kind":"triggerPlayer"}');
  expect(text).toContain('"optional":true');
  // The reflexive ability is inside the conditional with the sacrifice, made only when this resolution sacrificed.
  expect(text).toContain('"kind":"sacrifice","objects":{"kind":"this"}},{"kind":"reflexive"');
  expect(text).toContain('"ifThisWay":"sacrificed"');
});

/** Seat 0 controls the artifact; the game is at the end of the turn before the upkeep of `upkeepOf`, whose upkeep is the one that has been reached. */
function atUpkeep(doom: number, upkeepOf: 0 | 1 | 2): ScenarioGame {
  const before = ((upkeepOf + 2) % 3) as 0 | 1 | 2;
  const g = scenario({ seats: 3 })
    .define(FLOODGATES)
    .define(WALL)
    .seat(0)
    .battlefield(F, { counters: doom > 0 ? { doom } : {} })
    .battlefield(BEARS, WALL.name)
    .library(...FILLER)
    .seat(1)
    .battlefield(BEARS)
    .library(...FILLER)
    .seat(2)
    .battlefield(BEARS)
    .library(...FILLER)
    .at('end', { active: before, turn: 3 })
    .build();
  g.advanceTo('upkeep', { turn: 'next' });
  return g;
}

describe('each player is asked at their own upkeep', () => {
  test.each([0, 1, 2] as const)(
    'seat %i, in their upkeep, is the one who chooses, among put, remove and nothing',
    (who) => {
      const g = atUpkeep(1, who);
      expect(g.state.turn.activeSeat).toBe(who);
      g.passAll();
      expect(g.state.pending?.kind).toBe('chooseOption');
      expect(g.state.pending?.seat).toBe(who);
      expect(g.state.pending?.kind === 'chooseOption' && g.state.pending.options).toEqual([
        PUT,
        REMOVE,
        NOTHING,
      ]);
    },
  );

  test('putting a counter: one more doom counter, nothing sacrificed below three', () => {
    const g = atUpkeep(1, 1);
    g.passAll();
    g.act(1).chooseOption(PUT);
    g.passAll();
    expect(g.object(F).counters.doom).toBe(2);
    g.expect.zone(F, 'battlefield');
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('removing a counter: one doom counter fewer', () => {
    const g = atUpkeep(2, 2);
    g.passAll();
    g.act(2).chooseOption(REMOVE);
    g.passAll();
    expect(g.object(F).counters.doom).toBe(1);
    g.expect.zone(F, 'battlefield');
    g.expect.invariants();
  });

  test('doing nothing (the player may choose neither): the counters stay', () => {
    const g = atUpkeep(1, 1);
    g.passAll();
    g.act(1).chooseOption(NOTHING);
    g.passAll();
    expect(g.object(F).counters.doom).toBe(1);
    g.expect.zone(F, 'battlefield');
    g.expect.invariants();
  });

  test('removing with none on it does nothing, and nothing is sacrificed', () => {
    const g = atUpkeep(0, 1);
    g.passAll();
    g.act(1).chooseOption(REMOVE);
    g.passAll();
    expect(g.object(F).counters.doom ?? 0).toBe(0);
    g.expect.zone(F, 'battlefield');
    g.expect.invariants();
  });
});

describe('the third counter: sacrifice, then 6 damage to each creature', () => {
  test("an opponent's upkeep: the artifact of seat 0 is sacrificed and every creature takes 6", () => {
    const g = atUpkeep(2, 1);
    g.passAll();
    g.act(1).chooseOption(PUT);
    g.passAll();
    g.expect.zone(F, 'graveyard', { seat: 0 });
    // The reflexive ability, made by the sacrifice, has resolved: the 2/2s of every seat (the controller's own included) are dead, the 0/7 survives with damage.
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.zone(WALL.name, 'battlefield', { seat: 0 });
    expect(g.object(WALL.name).damage).toBe(6);
    g.expect.invariants();
  });

  test("the controller's own upkeep works the same", () => {
    const g = atUpkeep(2, 0);
    g.passAll();
    g.act(0).chooseOption(PUT);
    g.passAll();
    g.expect.zone(F, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('doing nothing with three on it still sacrifices it: the test is after the choice', () => {
    const g = atUpkeep(3, 2);
    // It has three counters before the upkeep, put some other way: nothing happened to it yet (ruling 2020-04-17).
    g.expect.zone(F, 'battlefield');
    g.passAll();
    g.act(2).chooseOption(NOTHING);
    g.passAll();
    g.expect.zone(F, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('removing one of three leaves two: not sacrificed, no damage', () => {
    const g = atUpkeep(3, 1);
    g.passAll();
    g.act(1).chooseOption(REMOVE);
    g.passAll();
    expect(g.object(F).counters.doom).toBe(2);
    g.expect.zone(F, 'battlefield');
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('below three nothing is dealt: the reflexive ability needs the sacrifice of this resolution', () => {
    const g = atUpkeep(0, 1);
    g.passAll();
    g.act(1).chooseOption(PUT);
    g.passAll();
    expect(g.object(F).counters.doom).toBe(1);
    expect(g.object(WALL.name).damage).toBe(0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('the same shape with a sacrifice the controller chooses (SYNTHETIC)', () => {
  const DIAL = parsed(
    'SYNTHETIC Doom Dial',
    'Artifact',
    'At the beginning of your upkeep, put a doom counter on ~. Then if it has two or more doom counters on it, sacrifice a creature. When you do, draw a card.',
  );

  function upkeep(creatures: readonly string[]): ScenarioGame {
    const g = scenario({ seats: 3 })
      .define(DIAL)
      .seat(0)
      .battlefield(DIAL.name, { counters: { doom: 1 } })
      .battlefield(...creatures)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    return g;
  }

  test('a creature sacrificed by this resolution creates the reflexive ability: a card is drawn', () => {
    const g = upkeep([BEARS]);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    // The card of the draw step, and the one of the reflexive ability.
    expect(g.state.seats[0]?.hand.length).toBe(hand + 2);
    g.expect.invariants();
  });

  test('nothing to sacrifice: nothing was done, so no reflexive ability is made (CR 603.12)', () => {
    const g = upkeep([]);
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    g.passAll();
    expect(g.object(DIAL.name).counters.doom).toBe(2);
    // Only the card of the draw step.
    expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
    g.expect.invariants();
  });
});
