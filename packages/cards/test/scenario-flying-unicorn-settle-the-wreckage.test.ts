// Settle the Wreckage (issue 1052, the "flying unicorn" deck), read from its real Oracle text and run by the engine at three seats.
// Pins: CR 115.1 (only the player is a target), CR 508.1k (only that player's attacking creatures are exiled), CR 701.23 and 608.2d (that player may search, for up to that many basic
// lands, which enter tapped under their control, CR 110.2a), and the 2017-09-29 rulings: an exiled commander counts, and the player may find fewer.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SETTLE = real('Settle the Wreckage');
const FILLER = Array.from({ length: 10 }, () => 'Island');

/**
 * Seat 1 attacks seat 0 with two Grizzly Bears (one of them, with `commander`, its commander) and keeps a third at home; seat 2 attacks seat 0 with one.
 * Seat 1's library holds three Forests among Islands.
 */
function attacked(commander = false): ScenarioGame {
  const b = scenario({ seats: 3 }).define(SETTLE);
  b.seat(0)
    .library(...FILLER)
    .hand(SETTLE.name)
    .battlefield('Plains', { count: 4 });
  b.seat(1)
    .library('Forest', 'Forest', 'Forest', ...FILLER)
    .battlefield('Grizzly Bears', { label: 'a', ...(commander ? { commander: true } : {}) })
    .battlefield('Grizzly Bears', { label: 'b' })
    .battlefield('Grizzly Bears', { label: 'home' });
  b.seat(2)
    .library(...FILLER)
    .battlefield('Grizzly Bears', { label: 'other' });
  const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
  g.advanceTo('declareAttackers');
  g.act(1).declareAttackers([
    { attacker: 'a', target: { player: 0 } },
    { attacker: 'b', target: { player: 0 } },
  ]);
  g.act(1).pass();
  g.act(2).pass();
  g.act(0).cast(SETTLE.name, { targets: [{ player: 1 }], pay: true });
  g.passAll();
  return g;
}

describe('Settle the Wreckage', () => {
  test("exiles that player's attackers only, and they find two basic lands, tapped", () => {
    const g = attacked();
    expect(g.find({ name: 'Grizzly Bears', zone: 'exile' })).toHaveLength(2);
    // The creature seat 1 kept home and seat 2's are not attacking seat 1's way: they stay.
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })).toHaveLength(2);
    g.act(1).accept();
    g.act(1).chooseCards('Forest[0]', 'Forest[1]');
    const forests = g.find({ name: 'Forest', zone: 'battlefield' });
    expect(forests).toHaveLength(2);
    for (const f of forests) g.expect.tapped(f.id, true);
    g.expect.invariants();
  });

  test('a third land is refused (that many is two), and they may find fewer', () => {
    const g = attacked();
    g.act(1).accept();
    expect(() => g.act(1).chooseCards('Forest[0]', 'Forest[1]', 'Forest[2]')).toThrow();
    g.act(1).chooseCards('Forest[0]');
    expect(g.find({ name: 'Forest', zone: 'battlefield' })).toHaveLength(1);
  });

  test('declining searches nothing', () => {
    const g = attacked();
    g.act(1).decline();
    expect(g.find({ name: 'Forest', zone: 'battlefield' })).toHaveLength(0);
  });

  test('an exiled commander counts, and its owner may then move it to the command zone (CR 903.9a)', () => {
    const g = attacked(true);
    g.act(1).accept();
    g.act(1).chooseCards('Forest[0]', 'Forest[1]');
    expect(g.find({ name: 'Forest', zone: 'battlefield' })).toHaveLength(2);
    g.act(1).sendToCommandZone();
    expect(g.state.seats[1]?.command).toHaveLength(1);
  });
});
