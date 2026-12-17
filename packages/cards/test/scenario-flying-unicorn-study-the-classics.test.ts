// Study the Classics (issue 1052, the "flying unicorn" deck), read from its real Oracle text and run by the engine at three seats.
// Pins: CR 122.1 (counters), the ruling of 2026-01-27 (doubling puts as many +1/+1 counters as the creature already has), and CR 608.2c (the life gained is the number of
// +1/+1 counters on that creature as the sentence is reached, after the doubling).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const STUDY = real('Study the Classics');
const FILLER = Array.from({ length: 10 }, () => 'Island');

function board(counters: number, seat: number): ScenarioGame {
  const b = scenario({ seats: 3 }).define(STUDY);
  for (let s = 0; s < 3; s += 1) b.seat(s).library(...FILLER);
  b.seat(0).hand(STUDY.name).battlefield('Forest', { count: 3 });
  b.seat(seat).battlefield(
    'Grizzly Bears',
    counters > 0 ? { counters: { '+1/+1': counters } } : {},
  );
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Study the Classics', () => {
  test('a creature with two counters gets one, then doubles to six, and you gain 6 life', () => {
    const g = board(2, 0);
    g.act(0).cast(STUDY.name, { targets: [{ name: 'Grizzly Bears', seat: 0 }], pay: true });
    g.passAll();
    g.expect.counters('Grizzly Bears', { '+1/+1': 6 });
    g.expect.pt('Grizzly Bears', 8, 8);
    g.expect.life(0, 46);
    g.expect.invariants();
  });

  test("on an opponent's creature with no counters: two counters, and the caster gains 2 life", () => {
    const g = board(0, 2);
    g.act(0).cast(STUDY.name, { targets: [{ name: 'Grizzly Bears', seat: 2 }], pay: true });
    g.passAll();
    g.expect.counters('Grizzly Bears', { '+1/+1': 2 });
    g.expect.life(0, 42);
    g.expect.life(2, 40);
  });
});
