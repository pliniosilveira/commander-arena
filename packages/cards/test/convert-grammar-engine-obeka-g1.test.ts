// Issue 1130 (Obeka deck): Blood Tyrant, read from its real Oracle text and run by the engine.
// "At the beginning of your upkeep, each player loses 1 life. Put a +1/+1 counter on this creature for each 1 life lost this way."
// "Whenever a player loses the game, put five +1/+1 counters on this creature."
// Pins: CR 119.3 (life loss), CR 608.2c (what the instruction before it did), CR 104.3 and 603.2 (a player loses the game for any reason), CR 800.4a.
// The rulings of Scryfall are in the comments of the tests they decide.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const TYRANT = real('Blood Tyrant'); // 5/5, flying, trample

function board(seats: number, life: readonly number[] = []) {
  let b = scenario({ seats }).define(TYRANT);
  for (let s = 0; s < seats; s += 1) {
    b = b
      .seat(s)
      .life(life[s] ?? 20)
      .library('Island', { count: 6 });
    if (s === 0) b = b.battlefield(TYRANT.name);
  }
  return b.at('end', { active: seats - 1 }).build();
}

describe('Blood Tyrant: the upkeep drain', () => {
  test('each player, its controller too, loses 1 life and it gets a counter for each (ruling 2009-02-01)', () => {
    const g = board(4);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('draw');
    for (const s of [0, 1, 2, 3] as const) g.expect.life(s, 19);
    g.expect.counters(TYRANT.name, { '+1/+1': 4 });
    g.expect.pt(TYRANT.name, 9, 9);
  });

  test('with two players it gets two counters', () => {
    const g = board(2);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('draw');
    g.expect.life(0, 19);
    g.expect.life(1, 19);
    g.expect.counters(TYRANT.name, { '+1/+1': 2 });
  });

  test('a player who left the game loses nothing and is not counted', () => {
    const g = board(3);
    g.act(2).concede();
    // Blood Tyrant's third ability triggered on the concession: five counters.
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('draw');
    g.expect.counters(TYRANT.name, { '+1/+1': 5 + 2 });
  });
});

describe('Blood Tyrant: whenever a player loses the game', () => {
  test('a concession triggers it (ruling 2009-02-01: no matter how a player loses)', () => {
    const g = board(3);
    g.act(2).concede();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.counters(TYRANT.name, { '+1/+1': 5 });
  });

  test('a player at 0 life after the drain triggers it too (state-based action, CR 704.5a)', () => {
    const g = board(3, [20, 1, 20]);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('draw');
    g.expect.hasLost(1);
    // three counters for the drain, five for the loss
    g.expect.counters(TYRANT.name, { '+1/+1': 3 + 5 });
    expect(g.state.result).toBeNull();
  });
});
