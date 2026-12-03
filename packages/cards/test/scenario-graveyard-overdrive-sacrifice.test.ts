// Graveyard Overdrive deck (issue 116), sacrifice group: the REAL Oracle text of Gluttonous Hellkite and Riveteers Charm (the golden corpus) goes through the grammar with no override and is
// played through applyAction in three-seat games. Pins: CR 701.21a (Sacrifice: the player who sacrifices chooses), CR 101.4 (APNAP order), CR 608.2c and 608.2d (resolving), CR 614.1c and
// 122.6 (enters with counters), CR 603.2 (the cast trigger resolves while the spell is still on the stack), CR 202.3 (mana value). Rules text could not be checked against the CR file in this session.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const HELLKITE = real('Gluttonous Hellkite');
const CHARM = real('Riveteers Charm');
const BEARS = 'Grizzly Bears'; // 2/2, mana value 2
const ELVES = 'Llanowar Elves'; // 1/1, mana value 1
const ANGEL = 'Serra Angel'; // 4/4, mana value 5
const LIBRARY = Array.from({ length: 10 }, () => 'Swamp');

describe('Gluttonous Hellkite: each player sacrifices X creatures, it enters with two counters for each', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(HELLKITE)
      .seat(0)
      .library(...LIBRARY)
      .hand(HELLKITE.name)
      .battlefield('Swamp', { count: 4 })
      .battlefield('Mountain', { count: 3 })
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ELVES, ANGEL)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('X = 1: each player with a creature sacrifices one; it enters with two counters for each one sacrificed', () => {
    const g = board();
    g.act(0).cast(HELLKITE.name, { x: 1, pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 1 });
    g.act(1).choosePermanents(ELVES);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.passAll();
    g.expect.zone(HELLKITE.name, 'battlefield', { seat: 0 });
    // Two creatures were sacrificed (seat 2 had none): four +1/+1 counters, not two times X.
    g.expect.counters(HELLKITE.name, { '+1/+1': 4 });
    g.expect.pt(HELLKITE.name, 7, 7);
    g.expect.invariants();
  });

  test('X = 2: the count is the creatures really sacrificed, not X and not X times the players', () => {
    const g = board();
    g.act(0).cast(HELLKITE.name, { x: 2, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
    g.passAll();
    g.expect.counters(HELLKITE.name, { '+1/+1': 6 });
    g.expect.invariants();
  });

  test('X = 0: nothing is sacrificed and it enters with no counters', () => {
    const g = board();
    g.act(0).cast(HELLKITE.name, { x: 0, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.counters(HELLKITE.name, {});
  });
});

describe('Riveteers Charm', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(CHARM)
      .seat(0)
      .library('Forest', 'Island', 'Plains', ...LIBRARY)
      .hand(CHARM.name)
      .battlefield('Swamp', 'Mountain', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ELVES, ANGEL, BEARS)
      .graveyard('Forest')
      .seat(2)
      .library(...LIBRARY)
      .battlefield(ELVES, ANGEL, BEARS)
      .at('precombatMain', { active: 0 })
      .build();

  test('mode 1: the target opponent sacrifices a creature with the greatest mana value; the other opponent is untouched', () => {
    const g = board();
    g.act(0).cast(CHARM.name, { modes: [0], targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.zone(ANGEL, 'graveyard', { seat: 2 });
    g.expect.zone(ELVES, 'battlefield', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('mode 1: with a tie for the greatest mana value the opponent chooses which to sacrifice (CR 608.2d)', () => {
    const g = scenario({ seats: 3 })
      .define(CHARM)
      .seat(0)
      .library(...LIBRARY)
      .hand(CHARM.name)
      .battlefield('Swamp', 'Mountain', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, BEARS, ELVES)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(CHARM.name, { modes: [0], targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 1 });
    g.act(1).choosePermanents(`${BEARS}[1]`);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(ELVES, 'battlefield', { seat: 1 });
  });

  test('mode 2: exiles the top three cards of the library, which may be played until your next end step', () => {
    const g = board();
    g.act(0).cast(CHARM.name, { modes: [1], pay: true });
    g.passAll();
    g.expect.zone('Plains', 'exile', { seat: 0 });
    g.expect.zone('Island', 'exile', { seat: 0 });
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.legal(0, { playLand: { name: 'Plains', seat: 0, zone: 'exile' } });
  });

  test('mode 3: exiles the graveyard of the target player', () => {
    const g = board();
    g.act(0).cast(CHARM.name, { modes: [2], targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.zone('Forest', 'exile', { seat: 1 });
  });
});
