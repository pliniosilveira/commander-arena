// "Whenever ~ attacks a player, for each other opponent, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary. Sacrifice those tokens at end of
// combat." read through the grammar and played through applyAction with two, three and four seats (Shredder, Shadow Master; CR 508.4, 506.3, 111.2, 707.9b, 205.4a, 603.7c, 701.21a).
// SYNTHETIC cards only: the wording is that of the real card with the name replaced by ~.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Mountain');

describe('"Whenever ~ attacks a player, for each other opponent, create a token that is a copy of ~ tapped and attacking that player, except it is not legendary."', () => {
  const master = parsed(
    'SYNTHETIC Parsed Shadow Master',
    'Legendary Creature — Mutant Ninja',
    "Whenever ~ attacks a player, for each other opponent, create a token that's a copy of ~ tapped and attacking that player, except it isn't legendary. Sacrifice those tokens at end of combat.",
    { manaCost: '{3}{B}', power: '3', toughness: '3', colors: ['B'] },
  );

  /** `seats` seats; seat 0 attacks seat `at` with the master (`m`). */
  function attacking(seats: 2 | 3 | 4, at = 1): ScenarioGame {
    const b = scenario({ seats })
      .define(master)
      .seat(0)
      .battlefield(master.name, { label: 'm' })
      .library(...FILLER);
    for (let seat = 1; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'm', target: { player: at } }]);
    return g;
  }
  const copies = (g: ScenarioGame) =>
    g
      .find({ name: master.name, zone: 'battlefield', seat: 0 })
      .map((o) => o.id)
      .filter((id) => id !== g.id('m'));
  const attackedBy = (g: ScenarioGame, id: string) =>
    g.state.combat?.attackers.find((a) => a.object === id)?.target;

  test('two seats: there is no other opponent, so no token', () => {
    const g = attacking(2);
    g.passAll();
    expect(copies(g)).toHaveLength(0);
  });

  test('three seats: one tapped token attacking the other opponent, not legendary, with the same name', () => {
    const g = attacking(3);
    g.passAll();
    const [token] = copies(g);
    expect(copies(g)).toHaveLength(1);
    const obj = token === undefined ? undefined : g.state.objects[token];
    expect(obj?.tapped).toBe(true);
    expect(token === undefined ? null : attackedBy(g, token)).toEqual({ kind: 'player', seat: 2 });
    // The attacker still attacks the player it was aimed at, and is still legendary.
    expect(attackedBy(g, g.id('m'))).toEqual({ kind: 'player', seat: 1 });
    g.expect.derived('m', { supertypes: ['legendary'] });
    const copy = { name: master.name, zone: 'battlefield', seat: 0, nth: 1 } as const;
    g.expect.derived(copy, { supertypes: [], types: ['creature'] });
    g.expect.invariants();
  });

  test('aiming at seat 2 sends the token to seat 1', () => {
    const g = attacking(3, 2);
    g.passAll();
    const [token] = copies(g);
    expect(token === undefined ? null : attackedBy(g, token)).toEqual({ kind: 'player', seat: 1 });
  });

  test('four seats: a token for each of the two other opponents, each attacking its own', () => {
    const g = attacking(4);
    g.passAll();
    const made = copies(g);
    expect(made).toHaveLength(2);
    const targets = made.map((id) => attackedBy(g, id));
    expect(targets).toContainEqual({ kind: 'player', seat: 2 });
    expect(targets).toContainEqual({ kind: 'player', seat: 3 });
    expect(targets).not.toContainEqual({ kind: 'player', seat: 1 });
    // The tokens were not declared as attackers: the trigger did not run again for them.
    g.expect.invariants();
  });

  test('the tokens are sacrificed as combat ends, the creature that attacked stays', () => {
    const g = attacking(4);
    g.passAll();
    expect(copies(g)).toHaveLength(2);
    g.advanceTo('postcombatMain', { block: false });
    expect(copies(g)).toHaveLength(0);
    expect(g.find({ name: master.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    g.expect.invariants();
  });
});
