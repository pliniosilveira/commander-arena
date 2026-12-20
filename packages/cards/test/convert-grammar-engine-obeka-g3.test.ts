// Issue 1130 (Obeka deck): Sin Prodder, read from its real Oracle text and run by the engine.
// "At the beginning of your upkeep, reveal the top card of your library. Any opponent may have you put that card into your graveyard. If a player does, this creature deals damage to that
// player equal to that card's mana value. Otherwise, put that card into your hand."
// Pins: CR 701.20a (reveal), CR 202.3 (mana value), CR 120.3 (damage), CR 101.4 and 608.2d (the opponents choose in turn order; ruling 2016-04-08: starting with the one after the
// controller, and once one does, the damage is dealt and nobody else is asked), CR 800.4a.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const PRODDER = real('Sin Prodder'); // 3/2, menace
const BEARS = 'Grizzly Bears'; // mana value 2

/** Seat `owner` controls Sin Prodder and has `top` on top of its library; the game is at the end step of the seat before it, so its upkeep is next. */
function board(seats: number, owner = 0, top: readonly string[] = [BEARS]) {
  let b = scenario({ seats }).define(PRODDER);
  for (let s = 0; s < seats; s += 1) {
    b = b.seat(s);
    if (s === owner) b = b.library(...top).battlefield(PRODDER.name);
    else b = b.library('Island', { count: 6 });
  }
  return b.at('end', { active: (owner - 1 + seats) % seats }).build();
}

type Game = ReturnType<typeof board>;

/** Walks to the upkeep and lets the trigger resolve up to the first question. */
function toQuestion(g: Game): void {
  g.advanceTo('upkeep', { turn: 'next' });
  g.expect.stack([`${PRODDER.name} (ability)`]);
  g.passAll();
}

describe('Sin Prodder', () => {
  test('the opponents are asked in turn order; the first to accept takes the damage and the card goes to the graveyard', () => {
    const g = board(3);
    toQuestion(g);
    g.expect.eventLog([{ kind: 'cardsRevealed', seat: 0, names: [BEARS] }]);
    g.expect.pending('confirmOptional', 1);
    expect(g.state.pending).toMatchObject({ purpose: 'anyOpponentMay' });
    g.act(1).decline();
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.life(2, 40 - 2);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
  });

  test('once one opponent accepts, nobody else is asked (ruling 2016-04-08)', () => {
    const g = board(4);
    toQuestion(g);
    g.act(1).accept();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.life(1, 40 - 2);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.step('upkeep', { active: 0 });
  });

  test('nobody accepts: the card goes into its controller’s hand', () => {
    const g = board(3);
    toQuestion(g);
    g.act(1).decline();
    g.act(2).decline();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    for (const s of [0, 1, 2] as const) g.expect.life(s, 40);
  });

  test('the order starts with the opponent after the controller (ruling 2016-04-08)', () => {
    const g = board(4, 2);
    toQuestion(g);
    const asked: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const d = g.state.pending;
      if (d?.kind !== 'confirmOptional') break;
      asked.push(d.seat);
      g.act(d.seat).decline();
    }
    expect(asked).toEqual([3, 0, 1]);
    g.expect.zone(BEARS, 'hand', { seat: 2 });
  });

  test('a land has mana value 0: the opponent who accepts is dealt no damage', () => {
    const g = board(2, 0, ['Forest']);
    toQuestion(g);
    g.act(1).accept();
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.life(1, 40);
  });

  test('an opponent who left the game is not asked', () => {
    const g = board(3);
    g.act(2).concede();
    toQuestion(g);
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('an empty library: nothing is revealed and nobody is asked', () => {
    const g = board(2, 0, []);
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.noEvent({ kind: 'cardsRevealed' });
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
  });
});
