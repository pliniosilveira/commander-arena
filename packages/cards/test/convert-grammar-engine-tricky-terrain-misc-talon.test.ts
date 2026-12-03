// The Tricky Terrain deck (issue 117), miscellaneous group, Talon Gates of Madara: "{4}: Put this card from your hand onto the battlefield." Read from the real card of the golden corpus and
// played through applyAction (CR 113.6b: an ability that works from the hand; 602.2: activating; 110.2a: it enters under its activator's control; 305.1: this is no land play).
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const GATES = real('Talon Gates of Madara');
const NAME = GATES.name;
const FILLER = Array.from({ length: 30 }, () => 'Island');
const INDEX = GATES.faces[0]?.abilities.findIndex((a) => a.kind === 'activated') ?? -1;

const game = (lands: number, where: 'hand' | 'battlefield' = 'hand', seats = 2) => {
  const b = scenario({ seats })
    .define(GATES)
    .seat(0)
    .library(...FILLER);
  if (where === 'hand') b.hand(NAME, 'Mountain');
  else b.battlefield(NAME);
  b.battlefield(...Array.from({ length: lands }, () => 'Forest'));
  for (let seat = 1; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
};

const offered = (g: ReturnType<typeof game>, seat: 0 | 1) =>
  getLegalActions(g.state, seat).some(
    (a) => a.kind === 'activate' && a.object === g.id(NAME) && a.abilityIndex === INDEX,
  );

describe('Talon Gates of Madara', () => {
  test('the ability works from the hand (CR 113.6b)', () => {
    expect(GATES.faces[0]?.abilities[INDEX]).toMatchObject({
      kind: 'activated',
      functionsIn: 'hand',
    });
  });

  test('{4} puts it from the hand onto the battlefield, with no land play used (CR 305.1)', () => {
    const g = game(4);
    g.act(0).activate(NAME, { ability: INDEX, pay: true });
    g.passAll();
    g.expect.zone(NAME, 'battlefield');
    g.expect.invariants();
    // The land play of the turn is still there: the card was put, not played.
    g.act(0).playLand('Mountain');
  });

  test('it enters under the control of the player who activated it (CR 110.2a)', () => {
    const g = game(4);
    g.act(0).activate(NAME, { ability: INDEX, pay: true });
    g.passAll();
    expect(g.view(0).battlefield.some((o) => o.name === NAME)).toBe(true);
  });

  test('it cannot be activated without {4}', () => {
    expect(offered(game(3), 0)).toBe(false);
    expect(offered(game(4), 0)).toBe(true);
  });

  test('it is not an ability of the battlefield: once there it cannot be activated again', () => {
    expect(offered(game(4, 'battlefield'), 0)).toBe(false);
  });

  test('an opponent cannot activate it from the hand of its owner (CR 602.2)', () => {
    const g = game(4, 'hand', 3);
    expect(offered(g, 1)).toBe(false);
    expect(offered(g, 0)).toBe(true);
  });
});
