// "At the beginning of your upkeep, any number of target players each mill two cards. If you're the monarch, each of those players mills ten cards instead." (Court of Cunning).
// Pins: CR 115.1 and 601.2c (a slot of any number of target players: none, some or all), CR 701.17 (mill), CR 725.1 (the monarch is a designation), CR 608.2c (the second sentence
// replaces the first when its condition holds, for the players the slot chose), CR 101.4 (more than one player). Cards are SYNTHETIC (src/cards/fixtures/synthetic-bard-misc.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const COURT = 'SYNTHETIC Court of Mills';
const LIBRARY = Array.from({ length: 20 }, () => 'Plains');

describe('the card is valid', () => {
  test(COURT, () => {
    expect(validateCard(syntheticCard(COURT))).toEqual([]);
  });
});

/** Three seats; seat 0 has the Court on the battlefield and it is the end of seat 2's turn, so the next upkeep is seat 0's. */
const game = (monarch: 0 | 1 | null) =>
  scenario({ seats: 3 })
    .seat(0)
    .battlefield(COURT)
    .library(...LIBRARY)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('end', { active: 2, turn: 5, ...(monarch === null ? {} : { monarch }) })
    .build();

const upkeep = (g: ReturnType<typeof game>, players: readonly (0 | 1 | 2)[]) => {
  g.advanceTo('upkeep', { turn: 'next' });
  g.act(0).chooseTargets(...players.map((player) => ({ player })));
  g.passAll();
};

const library = (g: ReturnType<typeof game>, seat: 0 | 1 | 2) =>
  g.state.seats[seat]?.library.length;

describe('the slot: any number of target players', () => {
  test('without the monarch each chosen player mills two cards, the others none', () => {
    const g = game(null);
    upkeep(g, [1, 2]);
    expect(library(g, 1)).toBe(18);
    expect(library(g, 2)).toBe(18);
    expect(library(g, 0)).toBe(20);
  });

  test('the controller may target themself', () => {
    const g = game(null);
    upkeep(g, [0]);
    expect(library(g, 0)).toBe(18);
    expect(library(g, 1)).toBe(20);
  });

  test('no target: nobody mills', () => {
    const g = game(null);
    upkeep(g, []);
    expect(library(g, 1)).toBe(20);
    expect(library(g, 2)).toBe(20);
  });
});

describe('"If you\'re the monarch, ... instead" (CR 725.1, 608.2c)', () => {
  test('as the monarch each chosen player mills ten cards, not two', () => {
    const g = game(0);
    upkeep(g, [1, 2]);
    expect(library(g, 1)).toBe(10);
    expect(library(g, 2)).toBe(10);
  });

  test('another player being the monarch does not count', () => {
    const g = game(1);
    upkeep(g, [1, 2]);
    expect(library(g, 1)).toBe(18);
    expect(library(g, 2)).toBe(18);
  });
});
