// Comforting Counsel (issue 1052, the "flying unicorn" deck), read from its real Oracle text and run by the engine at three seats.
// Pins: CR 122.1 (growth counters are counted on the enchantment itself), CR 611.3a (the "as long as" bonus applies while the condition holds and stops when it doesn't),
// CR 613.4c (+3/+3 is a layer 7c change), and the trigger "whenever you gain life" (CR 119.9: one event, one counter).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const COUNSEL = real('Comforting Counsel');
const FILLER = Array.from({ length: 10 }, () => 'Island');
const GAIN = 'SYNTHETIC Draw Three Gain Five';

function board(counters: number): ScenarioGame {
  const b = scenario({ seats: 3 }).define(COUNSEL);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .hand(GAIN)
    .battlefield('Island', { count: 3 })
    .battlefield('Grizzly Bears')
    .battlefield(COUNSEL.name, counters > 0 ? { counters: { growth: counters } } : {});
  b.seat(1).battlefield('Grizzly Bears');
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Comforting Counsel', () => {
  test('with four growth counters, creatures get nothing', () => {
    const g = board(4);
    g.expect.pt({ name: 'Grizzly Bears', seat: 0 }, 2, 2);
  });

  test('gaining life adds a growth counter, and at five your creatures (only yours) get +3/+3', () => {
    const g = board(4);
    g.act(0).cast(GAIN, { pay: true });
    g.passAll();
    // The life gain triggers the enchantment; its ability resolves next.
    g.passAll();
    g.expect.counters(COUNSEL.name, { growth: 5 });
    g.expect.pt({ name: 'Grizzly Bears', seat: 0 }, 5, 5);
    g.expect.pt({ name: 'Grizzly Bears', seat: 1 }, 2, 2);
    g.expect.invariants();
  });
});
