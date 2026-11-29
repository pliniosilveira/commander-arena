// Fiendlash through the grammar as a card with no override and played through applyAction with three seats, so the nodes the parser writes are what the engine runs. The name and the
// lines are the real ones; the mana cost is the printed one. The board is the engine's own fixtures (Grizzly Bears, Giant Spider, a SYNTHETIC vanilla planeswalker).
// Pins: CR 120.3 and 603.2 (the equipped creature being dealt damage triggers it, once for each source), CR 603.10a and 608.2h ("it" is the equipped creature and its power is read as
// the ability resolves, with the +2/+0 of the Equipment), CR 115.1 (the target is a player or a planeswalker), and that a creature the Equipment is not attached to does not trigger it.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4 with reach
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const FIENDLASH = parsed(
  'Fiendlash',
  'Artifact — Equipment',
  'Equipped creature gets +2/+0 and has reach.\nWhenever equipped creature is dealt damage, it deals damage equal to its power to target player or planeswalker.\nEquip {2}{R}',
  { manaCost: '{1}{R}', colors: ['R'] },
);

/** Seat 0's Spider carries Fiendlash and blocks the Bears of seat 1 (which attacks seat 0); seat 2 has a planeswalker; seat 0's other Bears carries nothing. */
const table = () => {
  const g = scenario({ seats: 3 })
    .define(FIENDLASH)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(FIENDLASH.name, { attachedTo: SPIDER })
    .battlefield(SPIDER, BEARS)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(WALKER)
    .at('precombatMain', { active: 1 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(1).declareAttackers([{ attacker: { name: BEARS, seat: 1 }, target: { player: 0 } }]);
  g.advanceTo('declareBlockers');
  return g;
};

describe('Fiendlash (CR 120.3, 603.2, 608.2h)', () => {
  test('the card is read whole', () => {
    expect(FIENDLASH.faces[0]?.abilities).toHaveLength(4);
  });

  test('the equipped creature is dealt damage: it deals damage equal to its power (with the +2/+0) to the player chosen', () => {
    const g = table();
    g.act(0).declareBlockers([
      { blocker: { name: SPIDER, seat: 0 }, attacker: { name: BEARS, seat: 1 } },
    ]);
    g.advanceTo('combatDamage', { until: 'combatDamage' });
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    // The Spider is 4/4 with Fiendlash: 4 damage to seat 2.
    g.expect.life(2, 36);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
  });

  test('a planeswalker can be the target too', () => {
    const g = table();
    g.act(0).declareBlockers([
      { blocker: { name: SPIDER, seat: 0 }, attacker: { name: BEARS, seat: 1 } },
    ]);
    g.advanceTo('combatDamage', { until: 'combatDamage' });
    g.act(0).chooseTargets(WALKER);
    g.passAll();
    g.expect.life(2, 40);
    // The damage removed all its loyalty, so it is no longer on the battlefield.
    g.expect.zone(WALKER, 'graveyard');
  });

  test('a creature without the Equipment that is dealt damage does not trigger it', () => {
    const g = table();
    g.act(0).declareBlockers([
      { blocker: { name: BEARS, seat: 0 }, attacker: { name: BEARS, seat: 1 } },
    ]);
    g.advanceTo('combatDamage', { until: 'combatDamage' });
    g.passAll();
    g.expect.life(2, 40);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
  });
});
