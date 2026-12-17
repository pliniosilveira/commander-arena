// Dazzling Reflection (issue 1052, the "flying unicorn" deck), read from its real Oracle text and run by the engine at three seats.
// Pins: CR 208.1 and 608.2h (the life is the target's power as the spell resolves; the ruling of 2016-01-22: it is gained then, not as damage is prevented), CR 615.1 and 615.8 (the
// next damage the creature would deal this turn, combat damage included, is prevented), CR 609.7a (the shield is fixed to that creature).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const REFLECTION = real('Dazzling Reflection');
const FILLER = Array.from({ length: 10 }, () => 'Island');

/** Seat 1 attacks seat 0 with Grizzly Bears (2 power, +2 from counters); seat 0 holds the instant. */
function attacked(): ScenarioGame {
  const b = scenario({ seats: 3 }).define(REFLECTION);
  for (let s = 0; s < 3; s += 1) b.seat(s).library(...FILLER);
  b.seat(0).hand(REFLECTION.name).battlefield('Plains', { count: 2 });
  b.seat(1).battlefield('Grizzly Bears', { counters: { '+1/+1': 2 } });
  const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
  g.advanceTo('declareAttackers');
  g.act(1).declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 0 } }]);
  return g;
}

describe('Dazzling Reflection', () => {
  test('on an attacker: you gain life equal to its power and its combat damage is prevented', () => {
    const g = attacked();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(REFLECTION.name, { targets: [{ name: 'Grizzly Bears', seat: 1 }], pay: true });
    g.passAll();
    g.expect.life(0, 44);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 44);
    g.expect.invariants();
  });

  test('without it, the attacker deals its damage (control)', () => {
    const g = attacked();
    g.advanceTo('endOfCombat');
    g.expect.life(0, 36);
  });
});
