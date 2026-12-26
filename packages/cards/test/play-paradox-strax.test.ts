// Strax, Sontaran Nurse (the real card of the golden corpus): "{2}, {T}, Sacrifice an artifact: Choose a player at random. When you do, Strax fights another target creature that player
// controls. Whenever Strax deals damage to a creature, put a +1/+1 counter on Strax." Pins CR 603.12 (the reflexive ability), 701.13 (random), 701.14 (fight).
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const STRAX = real('Strax, Sontaran Nurse');
const TRINKET = synthetic('SYNTHETIC Trinket', {
  types: ['artifact'],
  power: null,
  toughness: null,
});
const BEAR = synthetic('SYNTHETIC Bear', { power: 1, toughness: 1, manaCost: ['1'] });

function game(seed: number) {
  let b = scenario({ seats: 3 }).seed(seed);
  for (const c of [STRAX, TRINKET, BEAR]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield(STRAX.name, TRINKET.name, BEAR.name, 'Forest', 'Forest')
    .library('Forest');
  b = b.seat(1).battlefield(BEAR.name).library('Forest');
  b = b.seat(2).battlefield(BEAR.name).library('Forest');
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Strax', () => {
  test("a random player, then the controller picks that player's creature to fight, and the damage grows Strax", () => {
    const chosen = new Set<number>();
    for (let seed = 1; seed <= 24; seed++) {
      const g = game(seed);
      g.act(0).activate(STRAX.name, { pay: true });
      g.passAll();
      // Each player has one other creature, so the fight needs no choice between creatures: the random player's Bear is the one that dies.
      const bears = getView(g.state, 0).battlefield.filter((p) => p.name === BEAR.name);
      expect(bears).toHaveLength(2);
      const gone = [0, 1, 2].filter((seat) => !bears.some((p) => p.controller === seat));
      expect(gone).toHaveLength(1);
      chosen.add(gone[0] ?? -1);
      const after = getView(g.state, 0).battlefield.find((p) => p.name === STRAX.name);
      expect(after?.counters).toEqual({ '+1/+1': 1 });
      g.expect.invariants();
    }
    expect([...chosen].sort()).toEqual([0, 1, 2]);
  });
});
