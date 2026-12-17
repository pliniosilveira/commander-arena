// Chant of Vitu-Ghazi (issue 1052, the "flying unicorn" deck), read from its real Oracle text and run by the engine at three seats.
// Pins: CR 615.1 and 611.2c (all damage creatures would deal this turn is prevented, read as it would be dealt), CR 615.5 (the life is gained as the damage is prevented; the 2005-10-01
// ruling: each time the shield prevents damage), CR 119.9, and a source that is not a creature is not stopped.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const CHANT = real('Chant of Vitu-Ghazi');
const FILLER = Array.from({ length: 10 }, () => 'Island');

/** Seat 1 attacks seat 0 with two Grizzly Bears and seat 2 with nothing; seat 0 has eight Plains and the Chant. */
function attacked(): ScenarioGame {
  const b = scenario({ seats: 3 }).define(CHANT);
  for (let s = 0; s < 3; s += 1) b.seat(s).library(...FILLER);
  b.seat(0).hand(CHANT.name).battlefield('Plains', { count: 8 });
  b.seat(1)
    .battlefield('Grizzly Bears', { label: 'a' })
    .battlefield('Grizzly Bears', { label: 'b', counters: { '+1/+1': 1 } })
    .battlefield('Mountain')
    .hand('Lightning Bolt');
  const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
  g.advanceTo('declareAttackers');
  g.act(1).declareAttackers([
    { attacker: 'a', target: { player: 0 } },
    { attacker: 'b', target: { player: 0 } },
  ]);
  return g;
}

describe('Chant of Vitu-Ghazi', () => {
  test("the attackers' damage is prevented and you gain that much life", () => {
    const g = attacked();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(CHANT.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.advanceTo('endOfCombat');
    // 2 + 3 damage prevented, 5 life gained.
    g.expect.life(0, 45);
    g.expect.invariants();
  });

  test('damage from a source that is not a creature is dealt', () => {
    const g = attacked();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(CHANT.name, { pay: true });
    g.passAll();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });
});
