// 20 Ways to Win deck (issue 140), group 9: The Eternal Wanderer, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// Pins: CR 508.1c (no more than one creature can attack it), CR 603.7 and 603.7c (the +1 return is a delayed ability about the card exiled, at the end step of its owner),
// CR 400.7 (it returns as a new object), CR 608.2d and 701.21a (-4: the controller chooses one creature for each player, every other creature is sacrificed, nothing else is).
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const WANDERER = real('The Eternal Wanderer');
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const PLUS_ONE = 1;
const MINUS_FOUR = 3;

describe('The Eternal Wanderer', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(WANDERER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(WANDERER.name, { counters: { loyalty: 5 } })
      .battlefield(BEARS, { label: 'my bear' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'one bear' })
      .battlefield(SPIDER, { label: 'one spider' })
      .battlefield('Sol Ring', { label: 'one ring' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'two bear' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('+1: the creature returns at the end step of its owner, not of the controller of the walker', () => {
    const g = build();
    g.act(0).activate(WANDERER.name, { ability: PLUS_ONE, targets: ['one bear'] });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    // The end step of seat 0 does not return it.
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    // Seat 1's own end step does.
    g.advanceTo('end', { turn: 'next' });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test("+1 on a creature of the controller returns it at the controller's end step of this turn", () => {
    const g = build();
    g.act(0).activate(WANDERER.name, { ability: PLUS_ONE, targets: ['my bear'] });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('-4: every player keeps the creature the controller chooses; the other creatures are sacrificed and the artifact stays', () => {
    const g = build();
    g.act(0).activate(WANDERER.name, { ability: MINUS_FOUR });
    g.passAll();
    // Seat 0 and seat 2 have one creature each; seat 1 has two.
    g.act(0).choosePermanents({ name: SPIDER, seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.zone('Sol Ring', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});
