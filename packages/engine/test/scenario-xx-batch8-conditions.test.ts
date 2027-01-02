/**
 * Two turn-log conditions read through `evaluateCondition` (CR 119.3, CR 601.2a, CR 601.2i):
 * "you lost life this turn" and "you gained or lost life this turn" (`lifeLostThisTurn`), and
 * "you've cast a spell from your hand this turn" (`spellsCastThisTurn` with `fromHand`).
 */
import { expect, test } from 'vitest';
import type { Condition } from '../src/index';
import { evaluateCondition } from '../src/rules/conditions';
import { twoSeatGame } from './two-seat-helpers';

const LOST_1: Condition = { kind: 'youLostLifeThisTurn', atLeast: 1 };
const LOST_3: Condition = { kind: 'youLostLifeThisTurn', atLeast: 3 };
const LOST_4: Condition = { kind: 'youLostLifeThisTurn', atLeast: 4 };
const GAINED_OR_LOST: Condition = { kind: 'youLostLifeThisTurn', atLeast: 1, orGained: true };
const FROM_HAND: Condition = { kind: 'spellsCastThisTurn', atLeast: 1, fromHand: true };

function game() {
  return twoSeatGame(
    (b) =>
      b
        .hand('SYNTHETIC Graveyard Count')
        .battlefield('Swamp')
        .graveyard('Grizzly Bears', { count: 3 }),
    (b) => b.hand('Lightning Bolt').battlefield('Mountain'),
  );
}

test('life lost this turn counts only the life the controller lost, at least the amount', () => {
  const g = game();
  const holds = (c: Condition) => evaluateCondition(g.state, c, { controller: 0, source: null });
  expect([holds(LOST_1), holds(GAINED_OR_LOST)]).toEqual([false, false]);
  // Seat 0 gains life (Graveyard Count): not a loss, but "gained or lost" holds.
  g.act(0).cast('SYNTHETIC Graveyard Count', { pay: true });
  g.passAll();
  expect([holds(LOST_1), holds(GAINED_OR_LOST)]).toEqual([false, true]);
  // Seat 1's Lightning Bolt costs seat 0 3 life: a loss of at least 1 and 3, not 4.
  g.pass();
  g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
  g.passAll();
  expect([holds(LOST_1), holds(LOST_3), holds(LOST_4)]).toEqual([true, true, false]);
  // Another seat's loss is not the controller's: seat 1 lost nothing.
  expect(evaluateCondition(g.state, LOST_1, { controller: 1, source: null })).toBe(false);
});

test('a spell cast from the hand is counted by fromHand', () => {
  const g = game();
  const holds = () => evaluateCondition(g.state, FROM_HAND, { controller: 0, source: null });
  expect(holds()).toBe(false);
  g.act(0).cast('SYNTHETIC Graveyard Count', { pay: true });
  expect(holds()).toBe(true);
  // The opponent's spell is not the controller's.
  g.passAll();
  g.pass();
  g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
  expect(evaluateCondition(g.state, FROM_HAND, { controller: 1, source: null })).toBe(true);
});
