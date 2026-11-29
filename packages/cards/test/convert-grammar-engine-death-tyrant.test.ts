// Death Tyrant through the grammar as a card with no override and played through applyAction with three seats, so the nodes the parser writes are what the engine runs. The name and the
// lines are the real ones; the mana cost is the printed one. The board is the engine's own fixtures (Grizzly Bears, Giant Spider).
// Pins: CR 700.4 and 603.10a (a creature that dies: leaves-the-battlefield information), CR 603.2c ("an attacking creature you control or a blocking creature an opponent controls"
// is one ability that triggers for either, once for each creature that dies), and that only an attacker of the controller and a blocker of an opponent count.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const TYRANT = parsed(
  'Death Tyrant',
  'Creature — Beholder Skeleton',
  'Menace\nNegative Energy Cone — Whenever an attacking creature you control or a blocking creature an opponent controls dies, create a 2/2 black Zombie creature token.\n{5}{B}: Return this card from your graveyard to the battlefield tapped.',
  { manaCost: '{4}{B}', colors: ['B'], power: '4', toughness: '6' },
);

const zombies = (g: ReturnType<typeof build>, seat: 0 | 1 | 2) =>
  g.view(seat).battlefield.filter((o) => o.name === 'Zombie' && o.controller === 0).length;

/** Seat 0 has the Tyrant and Bears; seat 1 has Bears and a Spider; seat 2 has Bears. `active` attacks `target` with Bears. */
function build(active: 0 | 1, target: 0 | 1 | 2) {
  const g = scenario({ seats: 3 })
    .define(TYRANT)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(TYRANT.name, BEARS)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, SPIDER)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .at('precombatMain', { active })
    .build();
  g.advanceTo('declareAttackers');
  g.act(active).declareAttackers([
    { attacker: { name: BEARS, seat: active }, target: { player: target } },
  ]);
  return g;
}

describe('Death Tyrant (CR 603.2c, 603.10a, 700.4)', () => {
  test('the card is read whole', () => {
    expect(TYRANT.faces[0]?.abilities).toHaveLength(4);
  });

  test('its controller attacks and the attacker is blocked and dies: one Zombie; the blocker of the opponent dies too: another', () => {
    const g = build(0, 1);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: { name: BEARS, seat: 1 }, attacker: { name: BEARS, seat: 0 } },
    ]);
    g.advanceTo('combatDamage', { until: 'combatDamage' });
    // Two triggers (the attacker of seat 0 and the blocker of seat 1): the controller orders them (CR 603.3b).
    g.act(0).orderTriggers(0, 1);
    g.advanceTo('endOfCombat');
    // Both Bears dealt 2 damage to each other: the attacker of seat 0 and the blocker of seat 1 died, one Zombie for each.
    expect(zombies(g, 0)).toBe(2);
  });

  test('an attacker of an opponent that dies does not count, nor does a blocker of the controller', () => {
    const g = build(1, 0);
    g.advanceTo('declareBlockers');
    g.act(0).declareBlockers([
      { blocker: { name: BEARS, seat: 0 }, attacker: { name: BEARS, seat: 1 } },
    ]);
    g.advanceTo('endOfCombat');
    expect(zombies(g, 0)).toBe(0);
  });

  test("a blocker of another opponent counts when the attacker is an opponent's too", () => {
    const g = build(1, 2);
    g.advanceTo('declareBlockers');
    g.act(2).declareBlockers([
      { blocker: { name: BEARS, seat: 2 }, attacker: { name: BEARS, seat: 1 } },
    ]);
    g.advanceTo('endOfCombat');
    // The blocker belongs to seat 2, an opponent of seat 0: one Zombie. The attacker belongs to seat 1: none.
    expect(zombies(g, 0)).toBe(1);
  });

  test('a creature that is not attacking or blocking dies: nothing', () => {
    const g = build(0, 1);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([]);
    g.advanceTo('endOfCombat');
    expect(zombies(g, 0)).toBe(0);
  });
});
