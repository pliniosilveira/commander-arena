// Archangel Elspeth (issue 1052, the "flying unicorn" deck), read from its real Oracle text and run by the engine at three seats.
// Pins its −2: two +1/+1 counters on the target (CR 122.1), then the target becomes an Angel in addition to its other types (CR 205.1b, layer 4) and gains flying (layer 6),
// with no duration (CR 611.2a; the ruling of 2023-04-14: it lasts until the creature leaves the battlefield, so it is still an Angel with flying on a later turn).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const ELSPETH = real('Archangel Elspeth');
const FILLER = Array.from({ length: 10 }, () => 'Island');
/** The −2 is the second loyalty ability. */
const MINUS_TWO = 1;

function board(seat: number): ScenarioGame {
  const b = scenario({ seats: 3 }).define(ELSPETH);
  for (let s = 0; s < 3; s += 1) b.seat(s).library(...FILLER);
  b.seat(0).battlefield(ELSPETH.name, { counters: { loyalty: 4 } });
  b.seat(seat).battlefield('Grizzly Bears');
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Archangel Elspeth', () => {
  test('−2: two counters, and the creature is an Angel Bear with flying for good', () => {
    const g = board(0);
    g.act(0).activate(ELSPETH.name, {
      ability: MINUS_TWO,
      targets: [{ name: 'Grizzly Bears', seat: 0 }],
    });
    g.passAll();
    g.expect.counters(ELSPETH.name, { loyalty: 2 });
    g.expect.counters('Grizzly Bears', { '+1/+1': 2 });
    g.expect.pt('Grizzly Bears', 4, 4);
    g.expect.derived('Grizzly Bears', {
      types: ['creature'],
      subtypes: ['Bear', 'Angel'],
      keywords: ['flying'],
    });
    // No duration (CR 611.2a): still so on the next player's turn.
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived('Grizzly Bears', { subtypes: ['Bear', 'Angel'], keywords: ['flying'] });
    g.expect.invariants();
  });

  test("−2 on an opponent's creature changes that creature", () => {
    const g = board(2);
    g.act(0).activate(ELSPETH.name, {
      ability: MINUS_TWO,
      targets: [{ name: 'Grizzly Bears', seat: 2 }],
    });
    g.passAll();
    g.expect.derived('Grizzly Bears', { subtypes: ['Bear', 'Angel'], keywords: ['flying'] });
  });
});
