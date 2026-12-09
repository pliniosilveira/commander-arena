// "Whenever a creature an opponent controls dies, if ~ dealt damage to it this turn, draw a card." (Hawkeye, Avenging Archer; the SYNTHETIC Reaching Archer of
// src/cards/fixtures/synthetic-avengers-triggers.ts is its twin). Pins: CR 120.3 (damage a source dealt), CR 700.4 (dies), CR 603.10a (a death trigger looks back at the creature as it
// was on the battlefield), CR 400.7 (a permanent that left is a new object), CR 603.4 (the "if" is read as the event happens). Also at a table of three players: "an opponent" is any
// player but the controller of the ability.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ARCHER = 'SYNTHETIC Reaching Archer';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(ARCHER))).toEqual([]);
});

describe('two players', () => {
  const board = () =>
    scenario()
      .define(syntheticCard(ARCHER))
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT, BOLT)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .battlefield(ARCHER)
      .battlefield(BEARS, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(SPIDER, { label: 'spider' })
      .at('precombatMain', { active: 0 })
      .build();

  test('the Archer pings a creature, then it dies to a spell: a card is drawn (CR 120.3)', () => {
    const g = board();
    g.act(0).activate(ARCHER, { targets: ['bears'] });
    g.passAll();
    g.expect.damage('bears', 1);
    g.act(0).cast(`${BOLT}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('the Archer pings one creature and another dies: no card', () => {
    const g = board();
    g.act(0).activate(ARCHER, { targets: ['spider'] });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone('Island', 'hand', { seat: 0, count: 0 });
  });

  test('a creature that dies without the Archer having damaged it: no card', () => {
    const g = board();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone('Island', 'hand', { seat: 0, count: 0 });
  });

  test('a creature of your own that the Archer damaged and died: no card (it is not a creature an opponent controls)', () => {
    const g = board();
    g.act(0).activate(ARCHER, { targets: ['mine'] });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone('Island', 'hand', { seat: 0, count: 0 });
  });

  test('the Archer itself dies: nothing (a permanent that leaves does not see a death before it)', () => {
    const g = board();
    g.act(0).activate(ARCHER, { targets: ['bears'] });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: [ARCHER], pay: true });
    g.passAll();
    g.expect.zone('Island', 'hand', { seat: 0, count: 0 });
  });
});

describe('three players', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(syntheticCard(ARCHER))
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT, BOLT)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .battlefield(ARCHER)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears1' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'bears2' })
      .at('precombatMain', { active: 0 })
      .build();

  test('a creature of either opponent that the Archer damaged and that dies draws a card', () => {
    const g = board();
    g.act(0).activate(ARCHER, { targets: ['bears2'] });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['bears2'], pay: true });
    g.passAll();
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.act(0).cast(`${BOLT}[0]`, { targets: ['bears1'], pay: true });
    g.passAll();
    // The Archer did not damage that one (it was tapped for the other).
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.invariants();
  });
});
