// "Redistribute any number of players' life totals." (Reverse the Sands, issue 226): the engine's `redistributeLifeTotals`.
// Pins: CR 119.5 (the player gains or loses the difference), CR 119.7 and 119.8 (no total a player who can't gain life, or whose life total can't change, may not have),
// and the rulings of 2004-12-01 (the controller chooses who gets which total; a total is never split). The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SANDS = 'SYNTHETIC Shifting Sands';
const sands: CardDefinition = singleFace({
  name: SANDS,
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: Redistribute any number of players\u2019 life totals.',
  spell: { effect: { kind: 'redistributeLifeTotals' } },
});

const FREEZE = 'SYNTHETIC Freeze Their Life';
const freeze: CardDefinition = singleFace({
  name: FREEZE,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: Until end of turn, each opponent\u2019s life total can\u2019t change.',
  spell: {
    effect: {
      kind: 'preventPlayerLifeTotalChange',
      player: { kind: 'eachOpponent' },
      duration: 'untilEndOfTurn',
    },
  },
});

const IDOL = 'SYNTHETIC Joyless Idol'; // your opponents can't gain life

const game = (lives: readonly number[]) => {
  let b = scenario({ seats: lives.length })
    .define(sands)
    .define(freeze)
    .seat(0)
    .hand(SANDS, FREEZE)
    .battlefield('Plains', 'Plains', 'Plains');
  lives.forEach((life, seat) => {
    b = b.seat(seat as 0 | 1 | 2 | 3).life(life);
  });
  return b.at('precombatMain', { active: 0, turn: 3 });
};

const cast = (g: ReturnType<ReturnType<typeof game>['build']>) => {
  g.act(0).cast(SANDS, { pay: true });
  g.passAll();
};

const offered = (g: ReturnType<ReturnType<typeof game>['build']>): readonly string[] => {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'redistributeLife') throw new Error('no choice');
  return d.options;
};

test('the cards are valid', () => {
  expect(validateCard(sands)).toEqual([]);
});

describe('redistributeLifeTotals', () => {
  test('four seats: the controller asks in turn order and every total is used once', () => {
    const g = game([1, 10, 20, 30]).build();
    cast(g);
    expect(offered(g)).toEqual(['life:1', 'life:10', 'life:20', 'life:30']);
    g.act(0).chooseOption('life:30');
    expect(offered(g)).toEqual(['life:1', 'life:10', 'life:20']);
    g.act(0).chooseOption('life:1');
    g.act(0).chooseOption('life:10');
    g.expect.life(0, 30);
    g.expect.life(1, 1);
    g.expect.life(2, 10);
    g.expect.life(3, 20);
  });

  test('equal totals are offered once, and one remaining value is not asked for', () => {
    const g = game([7, 7, 7]).build();
    cast(g);
    g.expect.life(0, 7);
    g.expect.life(2, 7);
    expect(g.state.pending?.kind).not.toBe('chooseOption');
  });

  test('a player who can’t gain life is never given more, and no choice may strand them', () => {
    const g = game([5, 10, 20]).seat(0).battlefield(IDOL, 'Plains', 'Plains', 'Plains').build();
    cast(g);
    // Seat 1 (10) and seat 2 (20) can't gain life: seat 0 may take 20 only if the others can still take the rest, which seat 1 and seat 2 can (10 and 5).
    expect(offered(g)).toEqual(['life:5', 'life:10', 'life:20']);
    g.act(0).chooseOption('life:20');
    // Seat 1 may not have more than 10: 5 or 10, and then seat 2 takes the other.
    expect(offered(g)).toEqual(['life:5', 'life:10']);
    g.act(0).chooseOption('life:10');
    g.expect.life(0, 20);
    g.expect.life(1, 10);
    g.expect.life(2, 5);
  });

  test('a total that would leave a later player with nothing they may have is not offered', () => {
    // Seat 2 (10, the lowest) can't gain life: if seat 0 took 10, nobody could give seat 2 a total it may have.
    const g = game([20, 30, 10]).seat(0).battlefield(IDOL, 'Plains', 'Plains', 'Plains').build();
    cast(g);
    expect(offered(g)).toEqual(['life:20', 'life:30']);
  });

  test('a life total that can’t change stays', () => {
    const g = game([5, 10, 20]).build();
    g.act(0).cast(FREEZE, { pay: true });
    g.passAll();
    cast(g);
    // Both opponents are locked, so only seat 0's own total is left to it and nothing is asked.
    g.expect.life(0, 5);
    g.expect.life(1, 10);
    g.expect.life(2, 20);
    expect(g.state.pending?.kind).not.toBe('chooseOption');
  });
});
