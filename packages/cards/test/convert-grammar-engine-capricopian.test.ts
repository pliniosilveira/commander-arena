// Capricopian (Commander 2020, Enhanced Evolution deck, group G7): the REAL Oracle text from the corpus's golden.jsonl goes through the grammar as a card with no override, is defined in an
// engine scenario with three and four seats and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs.
// Pins: CR 602.2 (the player who activates an ability controls it), CR 506.3 and 508.5 (the player attacked), CR 508.7, 508.7a, 508.7c (reselecting what a creature attacks, the players an
// opponent of its controller), CR 602.5b (the "only during the declare attackers step" test), CR 107.3 and 614.1c (enters with X counters).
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
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const CAPRICOPIAN = real('Capricopian');
const NAME = CAPRICOPIAN.name;
const FILLER = Array.from({ length: 10 }, () => 'Island');

/** `seats` seats; seat 0 attacks the player `at` with a Capricopian that has two +1/+1 counters (as if cast with X = 2). */
function attack(seats: 3 | 4, at: number): ScenarioGame {
  let b = scenario({ seats })
    .define(CAPRICOPIAN)
    .seat(0)
    .battlefield(NAME, { label: 'cap', counters: { '+1/+1': 2 } })
    .library(...FILLER);
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s)
      .battlefield('Island', { count: 3 })
      .library(...FILLER);
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: 'cap', target: { player: at } }]);
  return g;
}

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(CAPRICOPIAN)).toEqual([]);
  });
});

describe('Capricopian with three seats', () => {
  test('the attacked player pays {2}, puts the counter on it and points it at the third player', () => {
    const g = attack(3, 1);
    g.act(0).pass();
    g.act(1).activate('cap', { pay: true });
    g.passAll();
    g.act(1).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'attackTarget') {
      throw new Error(`expected the choice of what to attack, got ${d?.kind}`);
    }
    expect(d.seat).toBe(1);
    expect([...d.options].sort()).toEqual(['player:1', 'player:2']);
    g.act(1).chooseOption('player:2');
    g.expect.counters('cap', { '+1/+1': 3 });
    g.advanceTo('combatDamage');
    g.expect.life(1, 40);
    g.expect.life(2, 37);
    g.expect.invariants();
  });

  test('another seat cannot activate it, nor can the player who controls it', () => {
    const g = attack(3, 1);
    g.act(0).pass();
    const r0 = g.act(0).try.activate('cap');
    expect(r0.ok).toBe(false);
    g.act(1).pass();
    // Seat 2 has priority now but is not attacked.
    const r2 = g.act(2).try.activate('cap');
    expect(r2.ok).toBe(false);
    expect(r2.ok === false ? r2.error : '').toMatch(/attacking/);
  });

  test('not after the declare attackers step', () => {
    const g = attack(3, 1);
    g.advanceTo('declareBlockers');
    expect(g.act(1).try.activate('cap').ok).toBe(false);
  });
});

describe('Capricopian with four seats', () => {
  test('the fourth player, attacked, may send it to either other opponent, and the one it lands on may do the same', () => {
    const g = attack(4, 3);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).activate('cap', { pay: true });
    g.passAll();
    g.act(3).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected the choice of what to attack');
    expect([...d.options].sort()).toEqual(['player:1', 'player:2', 'player:3']);
    g.act(3).chooseOption('player:1');
    g.expect.counters('cap', { '+1/+1': 3 });
    expect(g.state.combat?.attackers[0]?.target).toEqual({ kind: 'player', seat: 1 });
    // The seat attacked now is seat 1: it may activate it (the priority comes round again after the ability resolved).
    g.act(0).pass();
    g.act(1).activate('cap', { pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(1).chooseOption('player:2');
    g.expect.counters('cap', { '+1/+1': 4 });
    g.advanceTo('combatDamage');
    g.expect.life(2, 36);
    g.expect.life(1, 40);
    g.expect.life(3, 40);
  });
});
