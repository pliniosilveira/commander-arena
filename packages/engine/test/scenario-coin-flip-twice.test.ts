// "If you would flip a coin, instead flip two coins and ignore one." (Krark's Thumb): the card is SYNTHETIC (src/cards/fixtures/synthetic-coin.ts).
// Pins: CR 705.3 (a flip ignored is not won or lost), CR 614.1a, 614.5 (a replacement of the controller's flips; each applies once, so two make four coins).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const THUMB = 'SYNTHETIC Coin Thumb';
const GAMBLER = 'SYNTHETIC Coin Gambler'; // when it enters flip a coin; you win: gain 3; an opponent wins: you lose 1
const PLAINS = Array.from({ length: 8 }, () => 'Plains');

describe('the card is valid', () => {
  test(THUMB, () => {
    expect(validateCard(syntheticCard(THUMB))).toEqual([]);
  });
});

/** Seat 0 casts the Gambler with `thumbs` Thumbs in play (seat `owner` controls them) and calls Heads; seat 0's life afterwards. */
function cast(seed: number, thumbs: number, owner = 0) {
  const b = scenario()
    .seed(seed)
    .seat(0)
    .life(20)
    .library(...PLAINS)
    .hand(GAMBLER);
  const thumbList = Array.from({ length: thumbs }, () => THUMB);
  const g = (
    owner === 0
      ? b.battlefield('Mountain', 'Mountain', ...thumbList)
      : b.battlefield('Mountain', 'Mountain')
  )
    .seat(1)
    .life(20)
    .library(...PLAINS)
    .battlefield(...(owner === 1 ? thumbList : []))
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(GAMBLER, { pay: true });
  g.passAll();
  g.act(0).chooseOption('Heads');
  g.passAll();
  g.expect.invariants();
  return g.state.seats[0]?.life ?? Number.NaN;
}

describe('flip two coins and ignore one', () => {
  test('a Thumb never makes the flip worse and turns some lost flips into won ones', () => {
    let rescued = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const plain = cast(seed, 0);
      const thumb = cast(seed, 1);
      // The kept coin is a won flip when either coin won: 23 life, else 20.
      expect(thumb).toBeGreaterThanOrEqual(plain === 23 ? 23 : 20);
      if (plain === 20 && thumb === 23) rescued += 1;
    }
    expect(rescued).toBeGreaterThan(0);
  });

  test('a flip loses only when every coin lost: more Thumbs lose less', () => {
    let two = 0;
    let four = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      if (cast(seed, 1) === 20) two += 1;
      if (cast(seed, 2) === 20) four += 1;
    }
    expect(four).toBeLessThanOrEqual(two);
  });

  test("an opponent's Thumb does not change my flip", () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      expect(cast(seed, 1, 1)).toBe(cast(seed, 0));
    }
  });
});
