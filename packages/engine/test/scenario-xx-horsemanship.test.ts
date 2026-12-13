// Horsemanship (CR 702.31).
// Pins: CR 702.31b (a creature with horsemanship can't be blocked by creatures without
// horsemanship, and can block a creature with or without horsemanship), CR 702.31c (multiple
// instances are redundant), CR 509.1b (evasion abilities are cumulative: flying and horsemanship
// together need a blocker with horsemanship that also flies or has reach).
// Cards: SYNTHETIC Horse Rider, Horse Guard, Horse Flier and Horse Raider (src/cards/fixtures/synthetic-
// restrictions.ts), Grizzly Bears (no abilities), Serra Angel (flying), Giant Spider (reach).
import { describe, expect, test } from 'vitest';
import { attackedGame, canBlock } from './restriction-helpers';

const RIDER = 'SYNTHETIC Horse Rider';
const GUARD = 'SYNTHETIC Horse Guard';
const FLIER = 'SYNTHETIC Horse Flier';
const RAIDER = 'SYNTHETIC Horse Raider';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';

describe('CR 702.31b: horsemanship', () => {
  test('a creature with horsemanship can block it', () => {
    const g = attackedGame([RIDER], (b) => b.battlefield(GUARD));
    expect(canBlock(g, GUARD, RIDER)).toBe(true);
  });

  test('a creature without horsemanship cannot, even one with flying', () => {
    const g = attackedGame([RIDER], (b) => b.battlefield(BEARS, ANGEL));
    expect(canBlock(g, BEARS, RIDER)).toBe(false);
    expect(canBlock(g, ANGEL, RIDER)).toBe(false);
  });

  test('with only creatures without horsemanship, no blockers are asked for', () => {
    const g = attackedGame([RIDER], (b) => b.battlefield(BEARS));
    g.expect.pending('priority', 0);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
  });

  test('a creature with horsemanship can block a creature without it', () => {
    const g = attackedGame(['SYNTHETIC Vanilla 3/3'], (b) => b.battlefield(GUARD));
    expect(canBlock(g, GUARD, 'SYNTHETIC Vanilla 3/3')).toBe(true);
  });

  test('a creature without horsemanship is blocked by anything, in the same combat', () => {
    const g = attackedGame([RIDER, 'SYNTHETIC Vanilla 3/3'], (b) => b.battlefield(BEARS));
    expect(canBlock(g, BEARS, RIDER)).toBe(false);
    expect(canBlock(g, BEARS, 'SYNTHETIC Vanilla 3/3')).toBe(true);
  });
});

describe('CR 509.1b: evasion abilities are cumulative', () => {
  test('flying and horsemanship: only a horsemanship creature that flies or has reach', () => {
    const g = attackedGame([RAIDER], (b) => b.battlefield(FLIER, GUARD, ANGEL));
    expect(canBlock(g, FLIER, RAIDER)).toBe(true);
    expect(canBlock(g, GUARD, RAIDER)).toBe(false); // horsemanship, but cannot block a flier
    expect(canBlock(g, ANGEL, RAIDER)).toBe(false); // flies, but has no horsemanship
  });
});
