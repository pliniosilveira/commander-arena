// Aura of Courage deck: Ride the Avalanche read from its real Oracle text and run by the engine, at two and three seats.
// "The next spell you cast this turn can be cast as though it had flash. When you next cast a spell this turn, put X +1/+1 counters on up to one target creature, where X is the mana value of that spell."
// Pins: CR 601.3b, 702.8a (flash), CR 603.7, 603.7a (the spell that made the delayed ability is not one it sees), 603.7b (it triggers once, at the next spell), CR 603.3d (the target is chosen as it goes on the stack), CR 202.3.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const RIDE = real('Ride the Avalanche');

function board(seats: 2 | 3, active: 0 | 1): ScenarioGame {
  const b = scenario({ seats }).define(RIDE);
  b.seat(0)
    .library(...Array.from({ length: 5 }, () => 'Island'))
    .hand(RIDE.name)
    .hand('Serra Angel')
    .hand('Grizzly Bears')
    .battlefield('Forest')
    .battlefield('Island')
    .battlefield('Plains', { count: 7 })
    .battlefield('Llanowar Elves', { label: 'target' });
  b.seat(1).library(...Array.from({ length: 5 }, () => 'Plains'));
  if (seats === 3) b.seat(2).library(...Array.from({ length: 5 }, () => 'Swamp'));
  return b.at('precombatMain', { active, turn: 3 }).build();
}

/** The players before seat 0 pass priority, so seat 0 holds it. */
function toSeat0(g: ScenarioGame, seats: 2 | 3): void {
  g.act(1).pass();
  if (seats === 3) g.act(2).pass();
}

describe('Ride the Avalanche', () => {
  for (const seats of [2, 3] as const) {
    test(`the next spell puts counters equal to its mana value on the chosen creature, once, at ${seats} seats`, () => {
      const g = board(seats, 0);
      g.act(0).cast(RIDE.name, { pay: true });
      g.passAll();
      g.expect.counters('target', {});
      g.act(0).cast('Serra Angel', { pay: true });
      g.act(0).chooseTargets('target');
      g.passAll();
      g.expect.counters('target', { '+1/+1': 5 });
      // The delayed ability was used up by the first spell (CR 603.7b).
      g.act(0).cast('Grizzly Bears', { pay: true });
      g.passAll();
      g.expect.counters('target', { '+1/+1': 5 });
      g.expect.invariants();
    });

    test(`the next spell may be cast at the timing of an instant, once, at ${seats} seats`, () => {
      const g = board(seats, 1);
      toSeat0(g, seats);
      g.act(0).cast(RIDE.name, { pay: true });
      g.passAll();
      toSeat0(g, seats);
      g.act(0).cast('Grizzly Bears', { pay: true });
      g.act(0).chooseTargets('target');
      g.passAll();
      g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0, count: 1 });
      g.expect.counters('target', { '+1/+1': 2 });
      // The permission is used up: another creature spell is a sorcery-speed spell again, so not on an opponent's turn.
      expect(() => g.act(0).cast('Serra Angel', { pay: true })).toThrow();
    });
  }
});
