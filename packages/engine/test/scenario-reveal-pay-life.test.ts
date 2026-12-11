// "At the beginning of your upkeep, repeat the following process for each opponent in turn order. Reveal the top card of your library. That player may pay life equal to that card's
// mana value. If they do, exile that card. Otherwise, put it into your hand." (`revealTopPayLife`). Pins: CR 701.20a (Reveal), CR 202.3 (mana value; a land has 0), CR 119.4 (a player can
// pay life only if their life total is at least the amount; 0 life can always be paid), CR 101.4 (turn order). The card is SYNTHETIC (synthetic-reveal-pay-life.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const TOLL = 'SYNTHETIC Reveal Toll';
const ANGEL = 'Serra Angel'; // mana value 5
const BOLT = 'Lightning Bolt'; // mana value 1
const PLAINS = 'Plains'; // mana value 0

/** Seat 0 at its upkeep with the trigger on the stack; `library` is seat 0's library, top first; `lives` the life of every seat. */
function game(library: readonly string[], lives: readonly number[]) {
  let b = scenario({ seats: lives.length as 2 | 3 | 4 }).define(syntheticCard(TOLL));
  lives.forEach((life, seat) => {
    const s = b.seat(seat as 0 | 1 | 2 | 3).life(life);
    b = seat === 0 ? s.library(...library).battlefield(TOLL) : s.library(PLAINS, PLAINS);
  });
  const g = b.at('postcombatMain', { active: lives.length - 1, turn: 2 }).build();
  g.advanceTo('upkeep', { turn: 'next' });
  g.passAll();
  return g;
}

test('the card is valid', () => {
  expect(validateCard(syntheticCard(TOLL))).toEqual([]);
});

describe('repeat the process for each opponent in turn order', () => {
  test('with three opponents each is asked once in turn order, each about a new top card', () => {
    const g = game([ANGEL, BOLT, PLAINS, 'Plains'], [20, 20, 20, 20]);
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.expect.life(1, 15);
    g.expect.zone(ANGEL, 'exile', { seat: 0 });
    g.expect.pending('confirmOptional', 2);
    g.act(2).decline();
    g.expect.life(2, 20);
    g.expect.zone(BOLT, 'hand', { seat: 0 });
    // The land has mana value 0: seat 3 is asked, and paying 0 life exiles it.
    g.expect.pending('confirmOptional', 3);
    g.act(3).accept();
    g.expect.life(3, 20);
    g.expect.zone(PLAINS, 'exile', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('every card is revealed, by the controller, one per opponent (CR 701.20a)', () => {
    const g = game([ANGEL, BOLT, 'Plains'], [20, 20, 20]);
    g.act(1).accept();
    g.act(2).accept();
    const shown = g.events.filter((e) => e.kind === 'cardsRevealed');
    expect(shown.map((e) => [e.seat, e.names])).toEqual([
      [0, [ANGEL]],
      [0, [BOLT]],
    ]);
  });

  test('declining puts the card into the hand of the controller, not the opponent', () => {
    const g = game([ANGEL, 'Plains'], [20, 20]);
    g.act(1).decline();
    g.expect.zone(ANGEL, 'hand', { seat: 0 });
    g.expect.handSize(1, 0);
    g.expect.life(1, 20);
  });

  test('an opponent with too little life cannot pay: they are not asked and the card goes to the hand (CR 119.4)', () => {
    const g = game([ANGEL, BOLT, 'Plains'], [20, 4, 20]);
    // Seat 1 has 4 life and the card costs 5.
    g.expect.zone(ANGEL, 'hand', { seat: 0 });
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    g.expect.life(2, 19);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
  });

  test('life exactly equal to the amount can be paid', () => {
    const g = game([ANGEL, 'Plains'], [20, 5]);
    g.act(1).accept();
    g.expect.life(1, 0);
    g.expect.zone(ANGEL, 'exile', { seat: 0 });
  });

  test('an empty library reveals nothing and nobody is asked', () => {
    const g = game([], [20, 20, 20]);
    g.expect.pending('priority', 0);
    g.expect.stack([]);
    g.expect.handSize(0, 0);
    expect(g.events.filter((e) => e.kind === 'cardsRevealed')).toEqual([]);
  });

  test('a library of one card serves the first opponent only', () => {
    const g = game([ANGEL], [20, 20, 20]);
    g.act(1).decline();
    g.expect.pending('priority', 0);
    g.expect.stack([]);
    g.expect.zone(ANGEL, 'hand', { seat: 0 });
    g.expect.handSize(0, 1);
  });
});
