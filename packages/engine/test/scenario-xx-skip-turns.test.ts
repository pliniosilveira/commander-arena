// Skipped turns (CR 614.10, 500.7): "You skip your next two turns" and "Target player skips their next turn" take the turns off the player's next turns, in turn order, with the
// other players' turns going on; an extra turn the player would begin counts as a turn too. Cards are SYNTHETIC (src/cards/fixtures/synthetic-skip-turns.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { twoSeatGame } from './two-seat-helpers';

const LONG = 'SYNTHETIC Long Nap'; // you skip your next two turns
const SHORT = 'SYNTHETIC Short Nap'; // you skip your next turn
const STALLED = 'SYNTHETIC Stalled Hour'; // target player skips their next turn
const LESSON = 'SYNTHETIC Time Lesson'; // take an extra turn after this one
const ISLAND = 'Island';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const active = (g: ScenarioGame) => g.state.turn.activeSeat;
const nextTurn = (g: ScenarioGame) => g.advanceTo('upkeep', { turn: 'next' });

describe('"you skip your next two turns" (CR 614.10)', () => {
  test('the next two turns of the player do not begin; the opponent takes them all', () => {
    const g = twoSeatGame((b) => b.hand(LONG).battlefield(ISLAND));
    const first = g.state.turn.number;
    g.act(0).cast(LONG, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.turnsToSkip).toBe(2);
    nextTurn(g);
    expect(active(g)).toBe(1);
    expect(g.state.turn.number).toBe(first + 1);
    nextTurn(g); // seat 0's turn is skipped
    expect(active(g)).toBe(1);
    expect(g.state.turn.number).toBe(first + 2);
    expect(g.state.seats[0]?.turnsToSkip).toBe(1);
    nextTurn(g); // seat 0's second turn is skipped
    expect(active(g)).toBe(1);
    expect(g.state.seats[0]?.turnsToSkip ?? 0).toBe(0);
    nextTurn(g);
    expect(active(g)).toBe(0);
    g.expect.invariants();
  });

  test('"your next turn" is one turn only', () => {
    const g = twoSeatGame((b) => b.hand(SHORT).battlefield(ISLAND));
    g.act(0).cast(SHORT, { pay: true });
    g.passAll();
    nextTurn(g);
    expect(active(g)).toBe(1);
    nextTurn(g);
    expect(active(g)).toBe(1);
    nextTurn(g);
    expect(active(g)).toBe(0);
  });

  test('the skip is spent on the next turn, even an extra one', () => {
    const g = twoSeatGame((b) => b.hand(SHORT, LESSON).battlefield(ISLAND, ISLAND));
    g.act(0).cast(LESSON, { pay: true });
    g.passAll();
    g.act(0).cast(SHORT, { pay: true });
    g.passAll();
    nextTurn(g); // the extra turn of seat 0 is the next turn: skipped
    expect(g.state.turn.extra).not.toBe(true);
    expect(active(g)).toBe(1);
    expect(g.state.seats[0]?.turnsToSkip ?? 0).toBe(0);
    nextTurn(g);
    expect(active(g)).toBe(0);
  });
});

describe('"target player skips their next turn"', () => {
  test('an opponent skips; the player after them in the turn order is not affected', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(STALLED)
      .battlefield(ISLAND)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(STALLED, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    expect(g.state.seats[1]?.turnsToSkip).toBe(1);
    expect(g.state.seats[2]?.turnsToSkip).toBeUndefined();
    nextTurn(g); // seat 1 is passed over: seat 2 takes the turn
    expect(active(g)).toBe(2);
    expect(g.state.seats[1]?.turnsToSkip ?? 0).toBe(0);
    nextTurn(g);
    expect(active(g)).toBe(0);
    nextTurn(g);
    expect(active(g)).toBe(1);
    g.expect.invariants();
  });

  test('with four seats, two players skipping in a row are both passed over', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .hand(STALLED, STALLED)
      .battlefield(ISLAND, ISLAND)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(`${STALLED}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).cast(STALLED, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    nextTurn(g);
    expect(active(g)).toBe(3);
    nextTurn(g);
    expect(active(g)).toBe(0);
    nextTurn(g);
    expect(active(g)).toBe(1);
  });

  test('the player who skips the turn after their own turn is the one passed over', () => {
    const g = twoSeatGame((b) => b.hand(STALLED).battlefield(ISLAND));
    g.act(0).cast(STALLED, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    nextTurn(g);
    expect(active(g)).toBe(1);
    nextTurn(g);
    expect(active(g)).toBe(1);
  });
});
