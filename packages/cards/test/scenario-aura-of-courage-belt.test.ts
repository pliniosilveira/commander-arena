// Aura of Courage deck: Belt of Giant Strength read from its real Oracle text and run by the engine, at two and three seats.
// "Equipped creature has base power and toughness 10/10. Equip {10}. This ability costs {X} less to activate, where X is the power of the creature it targets."
// Pins: CR 601.2c (the target is chosen before the cost is worked out), CR 601.2f, 602.2b (the reduction takes only generic mana), CR 208.1, CR 702.6a (Equip), CR 613.4b (base 10/10).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const BELT = real('Belt of Giant Strength');

function board(seats: 2 | 3, lands: number): ScenarioGame {
  const b = scenario({ seats }).define(BELT);
  b.seat(0)
    .library(...Array.from({ length: 5 }, () => 'Island'))
    .battlefield(BELT.name)
    .battlefield('Serra Angel')
    .battlefield('Grizzly Bears')
    .battlefield('Plains', { count: lands });
  b.seat(1).library(...Array.from({ length: 5 }, () => 'Plains'));
  if (seats === 3) b.seat(2).library(...Array.from({ length: 5 }, () => 'Swamp'));
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Belt of Giant Strength', () => {
  for (const seats of [2, 3] as const) {
    test(`equipping a power 4 creature costs 6, and the creature becomes 10/10, at ${seats} seats`, () => {
      const g = board(seats, 6);
      g.act(0).activate(BELT.name, { pay: true, targets: ['Serra Angel'] });
      g.passAll();
      g.expect.pt('Serra Angel', 10, 10);
      g.expect.pt('Grizzly Bears', 2, 2);
      g.expect.invariants();
    });

    test(`a power 2 creature needs 8 mana, so 6 lands are not enough, at ${seats} seats`, () => {
      const g = board(seats, 6);
      expect(() =>
        g.act(0).activate(BELT.name, { pay: true, targets: ['Grizzly Bears'] }),
      ).toThrow();
    });

    test(`with 8 lands the power 2 creature can be equipped, at ${seats} seats`, () => {
      const g = board(seats, 8);
      g.act(0).activate(BELT.name, { pay: true, targets: ['Grizzly Bears'] });
      g.passAll();
      g.expect.pt('Grizzly Bears', 10, 10);
      g.expect.invariants();
    });
  }
});
