// The Judith deck (issue 948), damage group: the REAL Oracle text of End the Festivities, Fear, Fire, Foes! and Crackle with Power (the corpus's golden.jsonl, taken from the issue)
// goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction at a table of three seats, so "each opponent" and "the same
// controller" are read for every opponent, never for one. Pins: CR 120.3 (damage), CR 109.4 (the controller of a permanent), CR 115.1 + 601.2b-c (X is announced, then the targets are
// chosen: up to X of them), CR 107.3a (X in a damage amount), CR 608.2b (an illegal target is not affected). Real rulings: Crackle with Power with X = 1 costs {3}{R}{R} and deals
// five damage to one target; with X = 2 it costs {6}{R}{R} and deals ten to each of up to two targets (Scryfall, 2021-04-16). The other two cards have no rulings on Scryfall.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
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
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const ELVES = 'Llanowar Elves'; // 1/1
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const festivities = real('End the Festivities');
const fear = real('Fear, Fire, Foes!');
const crackle = real('Crackle with Power');

test.each([festivities, fear, crackle])('$name is valid', (card) => {
  expect(validateCard(card)).toEqual([]);
});

describe('End the Festivities: damage to each opponent and what they control', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(festivities)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .battlefield(BEARS, { label: 'mine' })
      .hand(festivities.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ELVES, { label: 'a1' })
      .battlefield(SPIDER, { label: 'a2' })
      .battlefield(WALKER, { label: 'aw', counters: { loyalty: 1 } })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ELVES, { label: 'b1' })
      .battlefield(WALKER, { label: 'bw', counters: { loyalty: 3 } })
      .at('precombatMain', { active: 0 })
      .build();

  test('every opponent, and every creature and planeswalker of every opponent, takes 1; the caster and its creatures take none', () => {
    const g = board();
    g.act(0).cast(festivities.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.damage('a2', 1);
    g.expect.damage('mine', 0);
    g.expect.zone(WALKER, 'graveyard', { seat: 1 });
    g.expect.zone(WALKER, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });
});

describe('Fear, Fire, Foes!: X to the target, 1 to each other creature of its controller', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(fear)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .battlefield(BEARS, { label: 'mine' })
      .hand(fear.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'a1' })
      .battlefield(ELVES, { label: 'a2' })
      .battlefield(BEARS, { label: 'a3' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ELVES, { label: 'b1' })
      .battlefield(SPIDER, { label: 'b2' })
      .at('precombatMain', { active: 0 })
      .build();

  test('only the creatures of the target creature controller take the 1 damage; the target takes X and the others of that player do not take X', () => {
    const g = board();
    g.act(0).cast(fear.name, { x: 2, targets: ['a1'], pay: true });
    g.passAll();
    g.expect.damage('a1', 2);
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.damage('a3', 1);
    g.expect.zone(ELVES, 'battlefield', { seat: 2 });
    g.expect.damage('b2', 0);
    g.expect.damage('mine', 0);
    g.expect.invariants();
  });

  test('aimed at a creature of the other opponent, the first opponent is untouched', () => {
    const g = board();
    g.act(0).cast(fear.name, { x: 1, targets: ['b2'], pay: true });
    g.passAll();
    g.expect.damage('b2', 1);
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.damage('a1', 0);
    g.expect.damage('a3', 0);
    g.expect.invariants();
  });

  test('aimed at a creature of the caster, only the caster creatures other than the target take 1', () => {
    const g = scenario({ seats: 3 })
      .define(fear)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Mountain', 'Mountain')
      .battlefield(BEARS, { label: 'mine' })
      .battlefield(SPIDER, { label: 'mine2' })
      .hand(fear.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'a1' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(fear.name, { x: 1, targets: ['mine'], pay: true });
    g.passAll();
    g.expect.damage('mine', 1);
    g.expect.damage('mine2', 1);
    g.expect.damage('a1', 0);
    g.expect.invariants();
  });
});

describe('Crackle with Power: five times X to each of up to X targets', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(crackle)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .battlefield('Mountain', 'Mountain')
      .hand(crackle.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'a1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b1' })
      .at('precombatMain', { active: 0 })
      .build();

  test('X = 1: {3}{R}{R}, five damage to one target (a player here)', () => {
    const g = board();
    g.act(0).cast(crackle.name, { x: 1, targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 35);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('X = 2: {6}{R}{R}, ten damage to each of two targets, a creature and a player', () => {
    const g = board();
    g.act(0).cast(crackle.name, { x: 2, targets: ['a1', { player: 2 }], pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.life(2, 30);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('"up to": with X = 2 it may be cast with one target', () => {
    const g = board();
    g.act(0).cast(crackle.name, { x: 2, targets: ['b1'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('X = 2 with two targets: both are hit', () => {
    const g = board();
    g.act(0).cast(crackle.name, { x: 2, targets: ['a1', 'b1'], pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });
});
