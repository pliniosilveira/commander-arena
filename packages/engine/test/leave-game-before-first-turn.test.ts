// A player concedes before the first turn of a game of three or four seats (CR 104.3a, 800.4): the others go on with the mulligan process and the opening-hand actions, then
// the first turn begins, the turn of the next player in turn order when the starting player has left. Pins: CR 103.5 and 103.6 (Starting the Game), 103.8 (the starting player
// takes the first turn), 800.4a (what leaving does), 800.4k (a player who has left does not begin a turn). The Leyline is SYNTHETIC; the other cards are real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type DeckConfig, deckOf } from '../src/index';
import { type ScenarioGame, startGame } from '../src/testing/index';

const LEYLINE = 'SYNTHETIC Opening Leyline';
const leyline = singleFace({
  name: LEYLINE,
  manaCost: ['U', 'U'],
  types: ['enchantment'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'If this card is in your opening hand, you may begin the game with it on the battlefield.',
  abilities: [{ kind: 'static', static: { kind: 'beginGameOnBattlefield' } }],
});

function landDeck(commander: string, land: string): DeckConfig {
  return {
    cards: deckOf([
      [commander, 1],
      [land, 99],
    ]),
    commanders: [0],
  };
}

function leylineDeck(commander: string): DeckConfig {
  return {
    cards: [...deckOf([[commander, 1]]), ...Array.from({ length: 99 }, () => leyline)],
    commanders: [0],
  };
}

const COMMANDERS = ['Isamaru, Hound of Konda', 'Yargle, Glutton of Urborg'];
const LANDS = ['Plains', 'Swamp'];

const lands = (seats: number, seed = 1) =>
  startGame({
    seed,
    decks: Array.from({ length: seats }, (_, i) =>
      landDeck(COMMANDERS[i % 2] ?? 'Isamaru, Hound of Konda', LANDS[i % 2] ?? 'Plains'),
    ),
  });

const leylines = (seats: number, seed = 3) =>
  startGame({
    seed,
    decks: Array.from({ length: seats }, (_, i) =>
      leylineDeck(COMMANDERS[i % 2] ?? 'Isamaru, Hound of Konda'),
    ),
  });

const starter = (g: ScenarioGame) => g.state.turn.activeSeat;
const hand = (g: ScenarioGame, seat: number) => g.state.seats[seat]?.hand ?? [];

function firstTurn(g: ScenarioGame, active: number): void {
  g.expect.step('upkeep', { active, turn: 1 });
  g.expect.eventLog([{ kind: 'turnBegan', seat: active, turn: 1 }]);
  expect(g.state.result).toBeNull();
  g.expect.invariants();
}

describe('CR 104.3a, 800.4, 103.5: a player concedes at a mulligan decision', () => {
  test('three seats: the starting player concedes at the first decision; the others still declare, and the next player takes the first turn (CR 800.4k)', () => {
    const g = lands(3);
    const a = starter(g);
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    g.act(a).concede();
    g.expect.hasLost(a);
    g.expect.pending('mulligan', b);
    g.act(b).keep();
    g.expect.pending('mulligan', c);
    g.act(c).keep();
    firstTurn(g, b);
    g.expect.noEvent({ kind: 'turnBegan', seat: a });
  });

  test('three seats: a player after the starting player concedes; the last player still declares, and the starting player takes the first turn', () => {
    const g = lands(3);
    const a = starter(g);
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    g.act(a).keep();
    g.act(b).concede();
    g.expect.pending('mulligan', c);
    g.act(c).keep();
    firstTurn(g, a);
  });

  test('three seats: a mulligan declared before the concession is still taken, and its player declares again', () => {
    const g = lands(3);
    const a = starter(g);
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    const handA = [...hand(g, a)];
    g.act(a).mulligan();
    g.act(b).keep();
    g.act(c).concede();
    g.expect.eventLog([{ kind: 'mulliganTaken', seat: a, count: 1 }]);
    expect(hand(g, a)).not.toEqual(handA);
    g.expect.pending('mulligan', a);
    g.act(a).keep();
    firstTurn(g, a);
  });

  test('four seats: the player who declared a mulligan concedes as it is asked again; the game begins without it', () => {
    const g = lands(4);
    const a = starter(g);
    const b = (a + 1) % 4;
    g.act(a).keep();
    g.act(b).mulligan();
    g.act((a + 2) % 4).keep();
    g.act((a + 3) % 4).keep();
    g.expect.pending('mulligan', b);
    g.act(b).concede();
    firstTurn(g, a);
  });

  test('the mirror: nobody concedes, and the starting player takes the first turn', () => {
    const g = lands(3);
    const a = starter(g);
    g.act(a).keep();
    g.act((a + 1) % 3).keep();
    g.act((a + 2) % 3).keep();
    firstTurn(g, a);
  });
});

describe('CR 104.3a, 800.4, 103.5: a player concedes while putting cards on the bottom', () => {
  test('three seats: the player concedes at the bottom decision; the game begins without it', () => {
    const g = lands(3);
    const a = starter(g);
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    g.act(a).keep();
    g.act(b).mulligan();
    g.act(c).keep();
    g.act(b).mulligan();
    g.act(b).keep();
    g.expect.pending('mulliganBottom', b);
    g.act(b).concede();
    g.expect.hasLost(b);
    firstTurn(g, a);
  });

  test('three seats: the starting player concedes at the bottom decision while another still declares', () => {
    const g = lands(3);
    const a = starter(g);
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    // Round 1: A and B take a mulligan (free). Round 2: A takes another, B keeps. Round 3: A keeps, then concedes at the bottom decision.
    g.act(a).mulligan();
    g.act(b).mulligan();
    g.act(c).keep();
    g.act(a).mulligan();
    g.act(b).keep();
    g.act(a).keep();
    g.expect.pending('mulliganBottom', a);
    g.act(a).concede();
    firstTurn(g, b);
  });
});

describe('CR 104.3a, 800.4, 103.6: a player concedes at an opening-hand question', () => {
  test('three seats: the starting player concedes at its first question; the others are still asked, and the next player takes the first turn', () => {
    const g = leylines(3);
    const a = starter(g);
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    for (const seat of [a, b, c]) g.act(seat).keep();
    g.expect.pending('confirmOptional', a);
    g.act(a).concede();
    const seen: number[] = [];
    for (let d = g.state.pending; d?.kind === 'confirmOptional'; d = g.state.pending) {
      seen.push(d.seat);
      g.act(d.seat).accept();
    }
    expect(seen).toEqual([...Array(7).fill(b), ...Array(7).fill(c)]);
    expect(g.state.battlefield).toHaveLength(14);
    firstTurn(g, b);
  });

  test('three seats: a player concedes after putting a card onto the battlefield; it leaves with the player, and the last player is still asked', () => {
    const g = leylines(3);
    const a = starter(g);
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    for (const seat of [a, b, c]) g.act(seat).keep();
    for (let i = 0; i < 7; i += 1) g.act(a).decline();
    g.expect.pending('confirmOptional', b);
    g.act(b).accept();
    g.act(b).concede();
    g.expect.pending('confirmOptional', c);
    for (let i = 0; i < 7; i += 1) g.act(c).decline();
    expect(g.state.battlefield).toHaveLength(0);
    firstTurn(g, a);
  });
});
