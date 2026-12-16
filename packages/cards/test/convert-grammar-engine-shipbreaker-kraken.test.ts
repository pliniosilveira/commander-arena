// Shipbreaker Kraken (Reap the Tides deck, group "untap step"): "When ~ becomes monstrous, tap up to four target creatures. Those creatures don't untap during their
// controllers' untap steps for as long as you control ~." read from its real Oracle text and run by the engine. Pins: CR 502.3 (what keeps a permanent from untapping),
// CR 611.2b (a duration "for as long as you control ~"; it does nothing when the duration is already over, and does not come back), CR 701.37a (Monstrosity), CR 701.26a (Tap).
// The CR text was not available here: the numbers are those the engine's comments cite.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { readAll } from './parser-p5-helpers';

const KRAKEN = real('Shipbreaker Kraken');
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const SWORDS = 'Murder';
// SYNTHETIC: a permanent gain of control, read from the line "Gain control of target creature."
const STEAL = parsed('SYNTHETIC Parsed Steal', 'Instant', 'Gain control of target creature.', {
  manaCost: '{U}',
  colors: ['U'],
});
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

/** Seat 0 controls the Kraken and eight Islands; seats 1 and 2 each control a creature (one of them already tapped). */
const build = () =>
  scenario({ seats: 3 })
    .define(KRAKEN)
    .define(STEAL)
    .seat(0)
    .library(...LIBRARY)
    .hand(STEAL.name)
    .battlefield(KRAKEN.name)
    .battlefield('Island', { count: 9 })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .hand(SWORDS, STEAL.name)
    .battlefield('Swamp', { count: 3 })
    .battlefield('Island')
    .seat(2)
    .library(...LIBRARY)
    .battlefield(ANGEL, { tapped: true })
    .at('precombatMain', { active: 0 })
    .build();

const monstrous = () => {
  const g = build();
  g.act(0).activate(KRAKEN.name).pay();
  g.passAll();
  g.act(0).chooseTargets(BEARS, ANGEL);
  g.passAll();
  return g;
};

describe('Shipbreaker Kraken: tap, and no untapping for as long as you control it', () => {
  test('the grammar reads the whole text', () => {
    const json = JSON.stringify(
      readAll(
        "When ~ becomes monstrous, tap up to four target creatures. Those creatures don't untap during their controllers' untap steps for as long as you control ~.",
        'creature',
      ).abilities,
    );
    expect(json).toContain('"restriction":"doesntUntap"');
    expect(json).toContain('"duration":"forAsLongAsYouControlThis"');
  });

  test('the targets are tapped, an already tapped one too, and stay tapped in the untap steps of their controllers (CR 502.3, 611.2b)', () => {
    const g = monstrous();
    g.expect.tapped(BEARS, true);
    g.expect.tapped(ANGEL, true);
    g.advanceTo('precombatMain', { turn: 'next' }); // seat 1's untap step
    g.expect.tapped(BEARS, true);
    g.advanceTo('precombatMain', { turn: 'next' }); // seat 2's untap step
    g.expect.tapped(ANGEL, true);
    g.expect.invariants();
  });

  test('they untap once the Kraken is gone (CR 611.2b)', () => {
    const g = monstrous();
    g.advanceTo('precombatMain', { turn: 'next' }); // seat 1's turn: still tapped
    g.act(1).cast(SWORDS, { targets: [KRAKEN.name], pay: true });
    g.passAll();
    g.expect.zone(KRAKEN.name, 'graveyard', { seat: 0 });
    g.advanceTo('precombatMain', { turn: 'next' }); // seat 2's untap step
    g.expect.tapped(ANGEL, false);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' }); // seat 1's next untap step
    g.expect.tapped(BEARS, false);
  });

  test('losing control of the Kraken before the trigger resolves still taps them, but they untap as usual (CR 611.2b)', () => {
    const g = build();
    g.act(0).activate(KRAKEN.name).pay();
    g.passAll();
    g.act(0).chooseTargets(BEARS, ANGEL);
    // The trigger is on the stack: the Kraken leaves before it resolves.
    g.pass(0);
    g.act(1).cast(SWORDS, { targets: [KRAKEN.name], pay: true });
    g.passAll();
    g.passAll();
    g.expect.tapped(BEARS, true);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.tapped(BEARS, false);
  });

  test('another player gaining control of the Kraken ends it for good, even if you take it back (CR 611.2b)', () => {
    const g = monstrous();
    g.advanceTo('precombatMain', { turn: 'next' }); // seat 1's turn
    g.act(1).cast(STEAL.name, { targets: [KRAKEN.name], pay: true });
    g.passAll();
    g.expect.zone(KRAKEN.name, 'battlefield', { seat: 1 });
    g.pass(1);
    g.pass(2);
    g.act(0).cast(STEAL.name, { targets: [KRAKEN.name], pay: true });
    g.passAll();
    g.expect.zone(KRAKEN.name, 'battlefield', { seat: 0 });
    g.advanceTo('precombatMain', { turn: 'next' }); // seat 2's untap step
    g.expect.tapped(ANGEL, false);
  });

  test('gaining control of an affected creature: it still does not untap in your untap step while you control the Kraken (CR 502.3, 611.2b)', () => {
    const g = monstrous();
    g.act(0).cast(STEAL.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' }); // seat 0's untap step again
    expect(g.state.turn.activeSeat).toBe(0);
    g.expect.tapped(BEARS, true);
  });
});
