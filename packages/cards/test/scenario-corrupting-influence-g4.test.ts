// Corrupting Influence deck (issue 152), group 4: Expand the Sphere, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// Pins: CR 701.20 and 401.2 (look at the top six), CR 110.2a (the lands enter under the caster's control), CR 401.4 (the rest go to the bottom), CR 701.34 (Proliferate),
// CR 608.2c (the number of lands put onto the battlefield is what the proliferation counts). Three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SPHERE = real('Expand the Sphere');
const TOP = ['Mountain', 'Grizzly Bears', 'Swamp', 'Grizzly Bears', 'Plains', 'Grizzly Bears'];

describe('Expand the Sphere', () => {
  const build = (library: readonly string[]) =>
    scenario({ seats: 3 })
      .define(SPHERE)
      .seat(0)
      .library(...library, 'Island', 'Island', 'Island')
      .hand(SPHERE.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .poison(2)
      .library(...Array.from({ length: 6 }, () => 'Plains'))
      .seat(2)
      .library(...Array.from({ length: 6 }, () => 'Plains'))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const cast = (library: readonly string[]) => {
    const g = build(library);
    g.act(0).cast(SPHERE.name, { pay: true });
    g.passAll();
    return g;
  };

  test('two lands among the top six enter tapped; the other four go to the bottom; nothing is proliferated', () => {
    const g = cast(TOP);
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Mountain', 'Swamp');
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
    g.expect.zone('Swamp', 'battlefield', { seat: 0 });
    g.expect.tapped('Mountain', true);
    g.expect.tapped('Swamp', true);
    g.expect.zone('Plains', 'library', { seat: 0 });
    g.expect.librarySize(0, 7);
    g.expect.pending('priority', 0);
    expect(g.state.seats[1]?.poison).toBe(2);
  });

  test('one land chosen: proliferate once', () => {
    const g = cast(TOP);
    g.act(0).chooseCards('Mountain');
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
    g.expect.pending('choosePermanent', 0);
    g.act(0).try.action({ kind: 'choosePermanents', objects: [], players: [1] });
    expect(g.state.seats[1]?.poison).toBe(3);
    g.expect.pending('priority', 0);
  });

  test('no land chosen: proliferate twice, each its own choice', () => {
    const g = cast(TOP);
    g.act(0).chooseCards();
    g.act(0).try.action({ kind: 'choosePermanents', objects: [], players: [1] });
    g.act(0).try.action({ kind: 'choosePermanents', objects: [], players: [1] });
    expect(g.state.seats[1]?.poison).toBe(4);
    g.expect.pending('priority', 0);
  });

  test('no land among the top six: proliferate twice', () => {
    const g = cast(Array.from({ length: 6 }, () => 'Grizzly Bears'));
    g.act(0).try.action({ kind: 'choosePermanents', objects: [], players: [1] });
    g.act(0).try.action({ kind: 'choosePermanents', objects: [], players: [1] });
    expect(g.state.seats[1]?.poison).toBe(4);
  });
});
