// Planar Portal deck, dice group: Reckless Endeavor read from its real Oracle text and run by the engine, at two and three seats.
// "Roll two d12 and choose one result. Reckless Endeavor deals damage equal to that result to each creature. Then create a number of Treasure tokens equal to the other result."
// Pins: CR 706.1 and 706.2 (each d12 is one draw of the seeded generator), CR 706.3 (the roll and what is done with its results are one ability: the controller chooses one result as the spell
// resolves), CR 120.3 (damage to each creature, whoever controls it), CR 111.2 (the controller makes the Treasure tokens), CR 608.2h (the counts are fixed when read).
import { nextInt } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SPELL = real('Reckless Endeavor');
const SEEDS = [1, 2, 3, 4, 5, 6];

/** The two d12 results the generator gives as it stands, in the order they are rolled. */
function rolls(g: ScenarioGame): [number, number] {
  const [first, rng] = nextInt(g.state.rng, 12);
  const [second] = nextInt(rng, 12);
  return [first + 1, second + 1];
}

/** Seat 0 has the spell and seven Mountains; every seat has a Grizzly Bears (2/2), which any result of 2 or more kills. */
function board(seed: number, seats: 2 | 3 = 2): ScenarioGame {
  const b = scenario({ seats }).seed(seed).define(SPELL);
  b.seat(0)
    .library(...Array.from({ length: 5 }, () => 'Island'))
    .hand(SPELL.name)
    .battlefield('Mountain', { count: 7 })
    .battlefield('Grizzly Bears', { label: 'mine' });
  b.seat(1)
    .library(...Array.from({ length: 5 }, () => 'Plains'))
    .battlefield('Grizzly Bears', { label: 'theirs' });
  if (seats === 3) {
    b.seat(2)
      .library(...Array.from({ length: 5 }, () => 'Swamp'))
      .battlefield('Grizzly Bears', { label: 'third' });
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Answers the choice of the result with the option that starts with the words given: the labels carry the numbers rolled. */
function choose(g: ScenarioGame, words: string): void {
  const pending = g.state.pending;
  if (pending?.kind !== 'chooseOption') throw new Error('no result to choose');
  const option = pending.options.find((o) => o.startsWith(words));
  if (option === undefined) throw new Error(`no option starts with ${words}`);
  g.act(0).chooseOption(option);
}

/** `seat` controls exactly `count` Treasure tokens (none when `count` is 0). */
function expectTreasures(g: ScenarioGame, seat: number, count: number): void {
  if (count === 0) g.expect.noObject('Treasure', { zone: 'battlefield', seat });
  else g.expect.zone('Treasure', 'battlefield', { seat, count });
}

describe('Reckless Endeavor', () => {
  test('rolls two d12 and asks which result is used: the higher result damages every creature, the lower makes that many Treasures (CR 706.3)', () => {
    for (const seed of SEEDS) {
      const g = board(seed);
      const [a, b] = rolls(g);
      g.act(0).cast(SPELL.name, { pay: true });
      g.passAll();
      expect(g.events.filter((e) => e.kind === 'dieRolled')).toMatchObject([
        { sides: 12, result: a },
        { sides: 12, result: b },
      ]);
      expect(g.state.pending?.kind).toBe('chooseOption');
      choose(g, 'Choose the higher result');
      expectTreasures(g, 0, Math.min(a, b));
      // 2/2 creatures all die to any result of 2 or more; the only way one lives is a result of 1.
      const damaged = Math.max(a, b);
      expect(damaged).toBeGreaterThanOrEqual(1);
      if (damaged >= 2) {
        g.expect.noObject('mine', { zone: 'battlefield' });
        g.expect.noObject('theirs', { zone: 'battlefield' });
      }
    }
  });

  test('choosing the lower result makes the higher number of Treasures instead', () => {
    for (const seed of SEEDS) {
      const g = board(seed);
      const [a, b] = rolls(g);
      g.act(0).cast(SPELL.name, { pay: true });
      g.passAll();
      choose(g, 'Choose the lower result');
      expectTreasures(g, 0, Math.max(a, b));
    }
  });

  test("the Treasure tokens are the controller's and the damage reaches every creature at three seats (CR 111.2, 120.3)", () => {
    const g = board(4, 3);
    const [a, b] = rolls(g);
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    choose(g, 'Choose the higher result');
    expectTreasures(g, 0, Math.min(a, b));
    expectTreasures(g, 1, 0);
    expectTreasures(g, 2, 0);
    if (Math.max(a, b) >= 2) {
      g.expect.noObject('third', { zone: 'battlefield' });
      g.expect.noObject('theirs', { zone: 'battlefield' });
      g.expect.noObject('mine', { zone: 'battlefield' });
    }
  });
});
