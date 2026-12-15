// "Each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference." (Tales of the Ancestors, with the AST the parser lowers it to).
// Pins: CR 121.1 (drawing), CR 402.1 (hand), CR 608.2c (each player's own difference, read when that player draws), CR 101.4 (the players act in order), and that a player with the
// biggest hand, or tied for it, draws nothing. Cards: a SYNTHETIC sorcery defined here and the real Island.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const TALES = 'SYNTHETIC Evening Out';

const tales = singleFaceCard({
  name: TALES,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Each player with fewer cards in hand ...',
  abilities: [],
  spell: {
    effect: {
      kind: 'forEachPlayer',
      players: { kind: 'eachPlayerWithFewerThanMost', stat: 'cardsInHand' },
      runsAs: 'each',
      effect: {
        kind: 'draw',
        player: { kind: 'you' },
        count: { kind: 'statGapToMost', stat: 'cardsInHand' },
      },
    },
  },
});

const handSizes = (g: ReturnType<typeof play>) => g.state.seats.map((s) => s.hand.length);

/** `me` extra cards in hand besides the spell, and the opponents' hand sizes. */
const play = (me: number, theirs: readonly number[]) => {
  let b = scenario({ seats: theirs.length + 1 })
    .define(tales)
    .seat(0)
    .hand(TALES, ...Array.from({ length: me }, () => 'Island'))
    .battlefield('Island')
    .library(...Array.from({ length: 12 }, () => 'Island'));
  theirs.forEach((n, i) => {
    b = b
      .seat(i + 1)
      .hand(...Array.from({ length: n }, () => 'Island'))
      .library(...Array.from({ length: 12 }, () => 'Island'));
  });
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast(TALES, { pay: true });
  g.passAll();
  return g;
};

describe('each player with fewer cards in hand than the most draws cards equal to the difference', () => {
  test('the card is valid', () => {
    expect(validateCard(tales)).toEqual([]);
  });

  test('the player with the smallest hand draws up to the biggest, the biggest draws nothing', () => {
    // After casting, seat 0 has 1 card, seat 1 has 5: seat 0 draws 4.
    const g = play(1, [5]);
    expect(handSizes(g)).toEqual([5, 5]);
    g.expect.invariants();
  });

  test('each of several players draws their own difference', () => {
    // Seat 0 has 0 after the cast, seat 1 has 2, seat 2 has 5: they draw 5 and 3, the biggest 0.
    const g = play(0, [2, 5]);
    expect(handSizes(g)).toEqual([5, 5, 5]);
  });

  test('players tied for the most draw nothing', () => {
    const g = play(2, [2]);
    expect(handSizes(g)).toEqual([2, 2]);
  });
});
