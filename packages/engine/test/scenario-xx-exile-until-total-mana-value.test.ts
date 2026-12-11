// "Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value N or greater" (Tasha's Hideous Laughter).
// Pins: CR 701.13 (each opponent exiles from their own library, one card at a time), CR 202.3 (the mana value of each card exiled, a land is 0), CR 101.4 (each opponent, in turn order),
// an empty library ends the effect with nothing more exiled. Cards are SYNTHETIC (src/cards/fixtures/synthetic-bard-misc.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const LAUGHTER = 'SYNTHETIC Total Value Laughter';
const BEARS = 'Grizzly Bears'; // mana value 2
const ANGEL = 'Serra Angel'; // mana value 5

describe('the card is valid', () => {
  test(LAUGHTER, () => {
    expect(validateCard(syntheticCard(LAUGHTER))).toEqual([]);
  });
});

const cast = (theirLibrary: readonly string[], more: readonly string[] = []) => {
  const b = scenario({ seats: more.length > 0 ? 3 : 2 })
    .seat(0)
    .library('Plains', 'Plains')
    .hand(LAUGHTER)
    .battlefield('Island', 'Island', 'Island')
    .seat(1)
    .library(...theirLibrary);
  if (more.length > 0) b.seat(2).library(...more);
  const g = b.build();
  g.act(0).cast(LAUGHTER, { pay: true });
  g.passAll();
  return g;
};

describe('the stop', () => {
  test('exiles until the total reaches the number: the card that reaches it is exiled too, the rest stay', () => {
    // 2 + 5 = 7 >= 6: two cards. The third (a Plains) stays in the library.
    const g = cast([BEARS, ANGEL, 'Plains', 'Plains']);
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    expect(g.state.seats[1]?.library.length).toBe(2);
  });

  test('a card that exactly reaches the number stops it (or greater)', () => {
    // 5 + 0 + 0 = 5 < 6; + 2 = 7. A land counts 0 and keeps going.
    const g = cast([ANGEL, 'Plains', 'Plains', BEARS, 'Plains']);
    expect(g.state.seats[1]?.library.length).toBe(1);
  });

  test('a library that runs out ends the effect and exiles every card', () => {
    const g = cast(['Plains', BEARS, 'Plains']);
    expect(g.state.seats[1]?.library.length).toBe(0);
  });

  test('each opponent counts only their own cards', () => {
    const g = cast([ANGEL, BEARS, 'Plains'], [BEARS, BEARS, BEARS, BEARS, 'Plains']);
    // Seat 1: 5 + 2 = 7, two cards. Seat 2: 2 + 2 + 2 = 6, three cards.
    expect(g.state.seats[1]?.library.length).toBe(1);
    expect(g.state.seats[2]?.library.length).toBe(2);
  });

  test('the controller exiles nothing', () => {
    const g = cast([ANGEL, BEARS]);
    expect(g.state.seats[0]?.library.length).toBe(2);
  });
});
