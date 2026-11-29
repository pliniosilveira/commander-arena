// Planar Portal deck, dice group: Underdark Rift read from its real Oracle text and run by the engine.
// "{5}, {T}, Exile this land: Roll a d10. Put target artifact, creature, or planeswalker into its owner's library just beneath the top X cards of that library, where X is the result.
// Activate only as a sorcery."
// Pins: CR 706.1, 706.2 (the die is rolled as the ability resolves and its result is X), CR 401.7 and 401.1 (a card put into a library "just beneath the top X cards" goes below the first
// X cards of its owner's library, or on the bottom when there are fewer), CR 602.5d (sorcery-speed activation), CR 118.12 (the exile is a cost).
import { nextInt } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const RIFT = real('Underdark Rift');
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);

/** Seat 0 has the Rift and five Islands; seat 1 has a Grizzly Bears (`bear`) and a library of `libraryCards` Plains. */
function board(seed: number, libraryCards = 25, seats: 2 | 3 = 2): ScenarioGame {
  const b = scenario({ seats }).seed(seed).define(RIFT);
  b.seat(0)
    .library(...Array.from({ length: 10 }, () => 'Island'))
    .battlefield(RIFT.name, { label: 'rift' })
    .battlefield('Island', { count: 5 });
  b.seat(1)
    .library(...Array.from({ length: libraryCards }, () => 'Plains'))
    .battlefield('Grizzly Bears', { label: 'bear' });
  if (seats === 3) b.seat(2).library(...Array.from({ length: 10 }, () => 'Swamp'));
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** The position of the permanent labelled `label` in the library of `seat`, counted from the top (0 is the top card), or -1 when it is not there. */
function depth(g: ScenarioGame, seat: number, label: string): number {
  return (g.state.seats[seat]?.library ?? []).indexOf(g.id(label));
}

describe('Underdark Rift', () => {
  test('the d10 result X puts the target below exactly the top X cards of its owner library (CR 401.7, 706.2)', () => {
    for (const seed of SEEDS) {
      const g = board(seed);
      const x = (nextInt(g.state.rng, 10)[0] ?? -1) + 1;
      g.act(0).activate('rift', { targets: ['bear'], pay: true });
      g.passAll();
      expect(g.events.filter((e) => e.kind === 'dieRolled')).toMatchObject([
        { kind: 'dieRolled', seat: 0, sides: 10, result: x },
      ]);
      expect(depth(g, 1, 'bear')).toBe(x);
      expect(g.state.seats[1]?.library.length).toBe(26);
      g.expect.zone('Underdark Rift', 'exile');
    }
  });

  test('a library with fewer than X cards takes the permanent on the bottom', () => {
    const seed = SEEDS.find(
      (s) => (nextInt(scenario().seed(s).build().state.rng, 10)[0] ?? 0) + 1 > 2,
    );
    expect(seed).toBeDefined();
    const g = board(seed ?? 1, 2);
    g.act(0).activate('rift', { targets: ['bear'], pay: true });
    g.passAll();
    expect(g.state.seats[1]?.library.length).toBe(3);
    expect(depth(g, 1, 'bear')).toBe(2);
  });

  test('it works on a permanent of any other player, and a permanent goes to the library of its owner, at three seats (CR 108.3)', () => {
    const g = board(5, 25, 3);
    g.act(0).activate('rift', { targets: ['bear'], pay: true });
    g.passAll();
    expect(depth(g, 1, 'bear')).toBeGreaterThan(0);
    expect(g.state.seats[0]?.library.length).toBe(10);
    expect(g.state.seats[2]?.library.length).toBe(10);
  });

  test('it is a sorcery-speed ability: not during the opponent turn (CR 602.5d)', () => {
    const b = scenario().seed(3).define(RIFT);
    b.seat(0).battlefield(RIFT.name, { label: 'rift' }).battlefield('Island', { count: 5 });
    b.seat(1).library('Plains').battlefield('Grizzly Bears', { label: 'bear' });
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    expect(() => g.act(0).activate('rift', { targets: ['bear'], pay: true })).toThrow();
  });
});
