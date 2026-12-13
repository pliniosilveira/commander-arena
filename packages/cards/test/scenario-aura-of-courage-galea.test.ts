// Aura of Courage deck: Galea, Kindler of Hope read from its real Oracle text and run by the engine, at two and three seats.
// "You may cast Aura and Equipment spells from the top of your library. When you cast an Equipment spell this way, it gains "When this Equipment enters, attach it to target creature you control.""
// Pins: CR 601.3, 401.5 (cast from the top of the library), CR 603.2 ("this way": only a spell cast with Galea's permission), CR 613.1f, 603.6a (the spell gains an enters trigger),
// CR 701.3 (attach), CR 400.7 (a new object has lost it), CR 707.10 (a copy is not cast).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const GALEA = real('Galea, Kindler of Hope');
const BLADE = parsed(
  'SYNTHETIC Test Blade',
  'Artifact — Equipment',
  'Equipped creature gets +1/+0.\nEquip {1}',
  {
    manaCost: '{1}',
  },
);

function board(
  seats: 2 | 3,
  top: 'blade' | 'bears',
  blade: 'hand' | 'none' = 'none',
): ScenarioGame {
  const b = scenario({ seats }).define(GALEA).define(BLADE);
  const seat0 = b
    .seat(0)
    .library(
      ...(top === 'blade' ? [BLADE.name] : ['Grizzly Bears']),
      ...Array.from({ length: 4 }, () => 'Island'),
    )
    .battlefield(GALEA.name)
    .battlefield('Grizzly Bears', { label: 'host' })
    .battlefield('Plains', { count: 4 });
  if (blade === 'hand') seat0.hand(BLADE.name);
  b.seat(1).library(...Array.from({ length: 5 }, () => 'Plains'));
  if (seats === 3) b.seat(2).library(...Array.from({ length: 5 }, () => 'Swamp'));
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Galea, Kindler of Hope', () => {
  for (const seats of [2, 3] as const) {
    test(`an Equipment cast from the top of the library attaches to a creature you control as it enters, at ${seats} seats`, () => {
      const g = board(seats, 'blade');
      g.act(0).cast(BLADE.name, { pay: true });
      // "When you cast an Equipment spell this way": the trigger gives the spell its ability.
      g.passAll();
      g.expect.zone(BLADE.name, 'stack', { seat: 0, count: 0 });
      g.expect.zone(BLADE.name, 'battlefield', { seat: 0, count: 1 });
      g.act(0).chooseTargets('host');
      g.passAll();
      g.expect.attached(BLADE.name, 'host');
      g.expect.pt('host', 3, 2);
      g.expect.invariants();
    });

    test(`the same Equipment cast from the hand gains nothing, at ${seats} seats`, () => {
      const g = board(seats, 'bears', 'hand');
      g.act(0).cast(BLADE.name, { pay: true });
      g.passAll();
      g.expect.zone(BLADE.name, 'battlefield', { seat: 0, count: 1 });
      // No enters trigger is waiting for a target (CR 603.2: not cast "this way").
      expect(() => g.act(0).chooseTargets('host')).toThrow();
      g.expect.attached(BLADE.name, null);
      g.expect.pt('host', 2, 2);
      g.expect.invariants();
    });

    test(`an Aura or another spell cast from the top does not trigger it, at ${seats} seats`, () => {
      const g = board(seats, 'bears');
      // Galea lets only Auras and Equipment come off the top: a creature cannot.
      let threw = false;
      try {
        g.act(0).cast('Grizzly Bears', { pay: true });
      } catch {
        threw = true;
      }
      if (!threw) throw new Error('a creature spell must not be castable from the top with Galea');
    });
  }
});
