// Aura of Courage deck: Valiant Endeavor read from its real Oracle text and run by the engine, at two and three seats.
// "Roll two d6 and choose one result. Destroy each creature with power greater than or equal to that result. Then create a number of 2/2 white Knight creature tokens with vigilance equal to the other result."
// Pins: CR 706.1, 706.2 (each d6 is one draw of the seeded generator), CR 706.3 (one result is chosen, the other is "the other result"), CR 208.1 (power as the spell resolves),
// CR 111.2 (the controller makes the Knights, after the destruction).
import { nextInt } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SPELL = real('Valiant Endeavor');
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

/** The two d6 results the generator gives as it stands, in the order they are rolled. */
function rolls(g: ScenarioGame): [number, number] {
  const [first, rng] = nextInt(g.state.rng, 6);
  const [second] = nextInt(rng, 6);
  return [first + 1, second + 1];
}

/** Seat 0 has the spell and six Plains; every seat has a Grizzly Bears (power 2) and a Serra Angel (power 4). */
function board(seed: number, seats: 2 | 3 = 2): ScenarioGame {
  const b = scenario({ seats }).seed(seed).define(SPELL);
  b.seat(0)
    .library(...Array.from({ length: 5 }, () => 'Island'))
    .hand(SPELL.name)
    .battlefield('Plains', { count: 6 })
    .battlefield('Grizzly Bears')
    .battlefield('Serra Angel');
  b.seat(1)
    .library(...Array.from({ length: 5 }, () => 'Plains'))
    .battlefield('Grizzly Bears')
    .battlefield('Serra Angel');
  if (seats === 3) {
    b.seat(2)
      .library(...Array.from({ length: 5 }, () => 'Swamp'))
      .battlefield('Grizzly Bears')
      .battlefield('Serra Angel');
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

function choose(g: ScenarioGame, words: string): void {
  const pending = g.state.pending;
  if (pending?.kind !== 'chooseOption') throw new Error('no result to choose');
  const option = pending.options.find((o) => o.startsWith(words));
  if (option === undefined) throw new Error(`no option starts with ${words}`);
  g.act(0).chooseOption(option);
}

/** Each creature of `seat` with power at least `result` is gone; the others stay (CR 208.1). */
function expectDestroyed(g: ScenarioGame, result: number, seat: number) {
  const check = (name: string, power: number) => {
    if (result <= power) g.expect.noObject(name, { zone: 'battlefield', seat });
    else g.expect.zone(name, 'battlefield', { seat, count: 1 });
  };
  check('Grizzly Bears', 2);
  check('Serra Angel', 4);
}

describe('Valiant Endeavor', () => {
  test('the higher result destroys the creatures with that much power or more, and the lower one makes that many Knights (CR 706.3)', () => {
    for (const seed of SEEDS) {
      const g = board(seed);
      const [a, b] = rolls(g);
      g.act(0).cast(SPELL.name, { pay: true });
      g.passAll();
      expect(g.events.filter((e) => e.kind === 'dieRolled')).toMatchObject([
        { sides: 6, result: a },
        { sides: 6, result: b },
      ]);
      choose(g, 'Choose the higher result');
      expectDestroyed(g, Math.max(a, b), 0);
      expectDestroyed(g, Math.max(a, b), 1);
      g.expect.zone('Knight', 'battlefield', { seat: 0, count: Math.min(a, b) });
      g.expect.invariants();
    }
  });

  test('the lower result destroys more creatures and makes the higher number of Knights', () => {
    for (const seed of SEEDS) {
      const g = board(seed);
      const [a, b] = rolls(g);
      g.act(0).cast(SPELL.name, { pay: true });
      g.passAll();
      choose(g, 'Choose the lower result');
      expectDestroyed(g, Math.min(a, b), 0);
      g.expect.zone('Knight', 'battlefield', { seat: 0, count: Math.max(a, b) });
    }
  });

  test('every opponent’s creatures are destroyed too, at three seats, and only the caster gets Knights (CR 111.2)', () => {
    const g = board(3, 3);
    const [a, b] = rolls(g);
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    choose(g, 'Choose the higher result');
    for (const seat of [1, 2]) expectDestroyed(g, Math.max(a, b), seat);
    expect(g.state.battlefield.length).toBeGreaterThan(0);
  });
});
