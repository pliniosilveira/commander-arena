// "Exile target creature an opponent controls until target enchantment you control leaves the battlefield" (Calix, Destiny's Hand's second ability).
// Pins: CR 610.3 (the exile lasts until a permanent that is another target leaves), CR 610.3a and 610.3b (when that permanent has left already,
// nothing is exiled), CR 608.2b (an illegal target is not acted on), CR 610.3c (the card returns under its owner's control).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-until-leaves.ts). The opponent text is "an opponent controls": it goes through the same
// filter for any number of seats, and this test would hold with more.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const BOUND = 'SYNTHETIC Bound by Law';
const GRASP = 'SYNTHETIC Grasp of Law';
const DISPEL = 'SYNTHETIC Dispel Enchantment';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(BOUND))).toEqual([]);
});

const game = () =>
  scenario()
    .seat(0)
    .library(...LIBRARY)
    .hand(BOUND, DISPEL)
    .battlefield('Plains', 'Plains', 'Plains', 'Plains', GRASP)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .build();

describe('"until target enchantment you control leaves the battlefield"', () => {
  test('the creature is exiled, and returns when the other target leaves, not the spell', () => {
    const g = game();
    g.act(0).cast(BOUND, { targets: [BEARS, GRASP], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(GRASP, 'battlefield', { seat: 0 });
    g.act(0).cast(DISPEL, { targets: [GRASP], pay: true });
    g.passAll();
    g.expect.zone(GRASP, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('the creature stays exiled while the enchantment stays', () => {
    const g = game();
    g.act(0).cast(BOUND, { targets: [BEARS, GRASP], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(BOUND, 'graveyard', { seat: 0 });
  });

  test('if the enchantment leaves in response, nothing is exiled (CR 610.3b, 608.2b)', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .hand(BOUND, DISPEL)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', GRASP)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .build();
    g.act(0).cast(BOUND, { targets: [BEARS, GRASP], pay: true });
    g.act(0).cast(DISPEL, { targets: [GRASP], pay: true });
    g.passAll();
    g.expect.zone(GRASP, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });
});
