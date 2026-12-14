// "If you would draw a card while your library has no cards in it, you win the game instead." (Laboratory Maniac; CR 614.1a, 614.11, 121.6a, 104.2b, 121.4, 704.5b): the
// replacement `winInsteadOfDraw` of a permanent on the battlefield. The card is SYNTHETIC; the real card runs in packages/cards/test/convert-grammar-engine-lab-maniac.test.ts.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const wizard = (name: string, replacement: object) =>
  singleFace({
    name,
    manaCost: ['2', 'U'],
    types: ['creature'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC: if you would draw a card while your library is empty, you win.',
    abilities: [{ kind: 'replacement', replacement }] as never,
  });
const EMPTY = { kind: 'cardsInLibrary', compare: { cmp: 'atMost', value: 0 } } as const;
const MANIAC = wizard('SYNTHETIC Lab Wizard', { kind: 'winInsteadOfDraw', while: EMPTY });
const ALWAYS = wizard('SYNTHETIC Always Wizard', { kind: 'winInsteadOfDraw' });
const DRAW3 = 'SYNTHETIC Draw Three Gain Five';

function castDraw3(seats: 2 | 3, library: number, ...battlefield: string[]) {
  let b = scenario({ seats }).define(MANIAC).define(ALWAYS);
  b = b
    .seat(0)
    .hand(DRAW3)
    .battlefield('Island', { count: 3 })
    .battlefield(...battlefield);
  if (library > 0) b = b.library('Forest', { count: library });
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library('Plains', { count: 5 });
  const g = b.build();
  g.act(0).cast(DRAW3, { pay: true });
  return g;
}

describe('the card is valid', () => {
  test.each([MANIAC, ALWAYS])('validateCard', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('a draw with an empty library wins the game instead (CR 614.1a, 614.11, 121.6a, 104.2b)', () => {
  test.each([2, 3] as const)(
    'a spell that draws three: the first draw wins, the player does not lose for the empty library (%i seats)',
    (seats) => {
      const g = castDraw3(seats, 0, MANIAC.name);
      g.passAll();
      expect(g.state.result).toEqual({ kind: 'win', winner: 0 });
      g.expect.hasLost(0, false);
      g.expect.noEvent({ kind: 'drewFromEmptyLibrary' });
      g.expect.noEvent({ kind: 'cardDrawn' });
      for (let s = 1; s < seats; s += 1) g.expect.hasLost(s as 1 | 2, false);
      g.expect.invariants();
    },
  );

  test('the draw step with an empty library (CR 504.1): the active player wins', () => {
    const g = scenario({ seats: 3 })
      .define(MANIAC)
      .seat(0)
      .battlefield(MANIAC.name)
      .seat(1)
      .library('Plains', { count: 5 })
      .seat(2)
      .library('Plains', { count: 5 })
      .at('end', { active: 2, turn: 2 })
      .build();
    g.advanceTo('draw', { turn: 3 });
    expect(g.state.result).toEqual({ kind: 'win', winner: 0 });
    g.expect.hasLost(0, false);
  });

  test('with cards in the library the condition does not hold: the cards are drawn', () => {
    const g = castDraw3(3, 3, MANIAC.name);
    g.passAll();
    expect(g.state.result).toBeNull();
    g.expect.handSize(0, 3);
  });

  test('with the library emptied by the draws, the draw after the last card wins', () => {
    const g = castDraw3(2, 2, MANIAC.name);
    g.passAll();
    expect(g.state.result).toEqual({ kind: 'win', winner: 0 });
    g.expect.handSize(0, 2);
  });

  test('without the permanent the player loses as usual (CR 121.4, 704.5b)', () => {
    const g = castDraw3(3, 0);
    g.passAll();
    g.expect.hasLost(0);
    expect(g.state.result?.kind).not.toBe('win');
  });

  test('without a condition every draw wins, with cards in the library too', () => {
    const g = castDraw3(3, 5, ALWAYS.name);
    g.passAll();
    expect(g.state.result).toEqual({ kind: 'win', winner: 0 });
    g.expect.noEvent({ kind: 'cardDrawn' });
  });

  test('two of them: the draw is replaced once, one win', () => {
    const g = castDraw3(3, 0, MANIAC.name, MANIAC.name);
    g.passAll();
    expect(g.state.result).toEqual({ kind: 'win', winner: 0 });
    g.expect.invariants();
  });
});

describe('the replacement is for its controller only', () => {
  test('another player drawing from an empty library loses; the controller does not win', () => {
    const g = scenario({ seats: 3 })
      .define(MANIAC)
      .seat(0)
      .battlefield(MANIAC.name)
      .library('Forest', { count: 3 })
      .seat(1)
      .seat(2)
      .library('Plains', { count: 3 })
      .at('end', { active: 0, turn: 2 })
      .build();
    g.advanceTo('draw', { turn: 3 });
    g.expect.hasLost(1);
    expect(g.state.result?.kind).not.toBe('win');
    g.expect.hasLost(0, false);
  });
});
