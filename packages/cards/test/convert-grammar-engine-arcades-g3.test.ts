// Issue 1126 (Arcades deck), group 3: Wall of Frost and Wall of Junk, read from their real Oracle text and run by the engine.
// "Whenever this creature blocks a creature, that creature doesn't untap during its controller's next untap step."
// "When this creature blocks, return it to its owner's hand at end of combat."
// Pins: CR 509.3b (a "blocks a creature" trigger is about the creature blocked), CR 502.3 (the untap step), CR 603.7 and 603.7c (a delayed triggered ability made by a resolving
// ability), CR 511.1 (the end of combat step), CR 400.7 (a permanent that left the battlefield is a new object).
// The rulings of Scryfall are in the comments of the tests they decide.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const FROST = real('Wall of Frost'); // 0/7, defender
const JUNK = real('Wall of Junk'); // 0/7, defender
const BEARS = 'Grizzly Bears'; // 2/2

describe('Wall of Frost', () => {
  const board = (seats = 2) => {
    let b = scenario({ seats }).define(FROST).seat(0).library('Island', { count: 6 });
    b = b.battlefield(FROST.name).seat(1).library('Island', { count: 6 }).battlefield(BEARS);
    for (let s = 2; s < seats; s += 1) b = b.seat(s).library('Island', { count: 6 });
    return b.at('precombatMain', { active: 1 }).build();
  };

  test("the creature it blocks doesn't untap during its controller's next untap step (CR 509.3b, 502.3)", () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS);
    g.advanceTo('declareBlockers', { block: false });
    g.act(0).declareBlockers([{ blocker: FROST.name, attacker: BEARS }]);
    g.advanceTo('postcombatMain');
    g.expect.tapped(BEARS, true);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(BEARS, true);
  });

  test('it untaps as usual during the untap step after that one (ruling 2014-07-18: no effect on later turns)', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS);
    g.advanceTo('declareBlockers', { block: false });
    g.act(0).declareBlockers([{ blocker: FROST.name, attacker: BEARS }]);
    g.advanceTo('postcombatMain');
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(BEARS, false);
  });

  test('an attacker it does not block untaps as usual', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS);
    g.advanceTo('postcombatMain');
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(BEARS, false);
  });

  test("with three seats the blocked creature's own controller's next untap step is the one skipped", () => {
    const g = board(3);
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS, { player: 0 });
    g.advanceTo('declareBlockers', { block: false });
    g.act(0).declareBlockers([{ blocker: FROST.name, attacker: BEARS }]);
    g.advanceTo('postcombatMain');
    // Seat 2's turn, then seat 0's: no untap step of seat 1 yet.
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(BEARS, true);
    // Seat 1's next untap step: still tapped.
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(BEARS, true);
  });
});

describe('Wall of Junk', () => {
  const board = (seats = 2) => {
    let b = scenario({ seats }).define(JUNK).seat(0).library('Island', { count: 6 });
    b = b.battlefield(JUNK.name).seat(1).library('Island', { count: 6 }).battlefield(BEARS);
    for (let s = 2; s < seats; s += 1) b = b.seat(s).library('Island', { count: 6 });
    return b.at('precombatMain', { active: 1 }).build();
  };

  test("when it blocks, it returns to its owner's hand at end of combat (CR 603.7c, 511.1)", () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS);
    g.advanceTo('declareBlockers', { block: false });
    g.act(0).declareBlockers([{ blocker: JUNK.name, attacker: BEARS }]);
    g.advanceTo('combatDamage');
    g.expect.zone(JUNK.name, 'battlefield');
    g.advanceTo('postcombatMain');
    g.expect.zone(JUNK.name, 'hand', { seat: 0 });
    g.expect.life(0, 40);
  });

  test('when it does not block, it stays on the battlefield', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS);
    g.advanceTo('postcombatMain');
    g.expect.zone(JUNK.name, 'battlefield');
    g.expect.life(0, 38);
  });

  test('with three seats it blocks an attacker of another opponent and still returns to its owner', () => {
    const g = board(3);
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS, { player: 0 });
    g.advanceTo('declareBlockers', { block: false });
    g.act(0).declareBlockers([{ blocker: JUNK.name, attacker: BEARS }]);
    g.advanceTo('postcombatMain');
    g.expect.zone(JUNK.name, 'hand', { seat: 0 });
  });
});
