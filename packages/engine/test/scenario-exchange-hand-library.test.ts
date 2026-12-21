// "Exchange your hand and library, then shuffle." (Mordenkainen's −10: `exchangeHandAndLibrary`, then a `shuffle`).
// Pins: CR 701.12d and 701.12f (Exchange: cards of one zone are exchanged with the cards of another, even when one is empty), CR 121.1 (a card put into the hand this way is not
// drawn), CR 401.1 (the library stays hidden), CR 701.24 (Shuffle).
// Cards: a SYNTHETIC sorcery of this file, the real basic lands and Grizzly Bears.
import { describe, expect, test } from 'vitest';
import { getView } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { handNames, libraryNames } from './scry-helpers';

const SPELL = 'SYNTHETIC Mind Swap';

const spell = singleFaceCard({
  name: SPELL,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Exchange your hand and library, then shuffle.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [{ kind: 'exchangeHandAndLibrary' }, { kind: 'shuffle', player: { kind: 'you' } }],
    },
  },
});

const game = (hand: readonly string[], library: readonly string[], seats: 2 | 3 = 2) => {
  let b = scenario({ seats })
    .define(spell)
    .seat(0)
    .hand(SPELL, ...hand)
    .battlefield('Island')
    .library(...library);
  b = b.seat(1).hand('Swamp').library('Plains', 'Plains');
  if (seats === 3) b = b.seat(2).hand('Mountain').library('Plains', 'Plains');
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(SPELL, { pay: true });
  g.passAll();
  return g;
};

describe('exchange your hand and library, then shuffle', () => {
  test('the hand becomes the library and the library the hand, and nothing is drawn', () => {
    const g = game(['Grizzly Bears', 'Mountain'], ['Forest', 'Plains', 'Swamp']);
    expect(handNames(g).sort()).toEqual(['Forest', 'Plains', 'Swamp']);
    expect(libraryNames(g).sort()).toEqual(['Grizzly Bears', 'Mountain']);
    // CR 121.1: the cards were put into the hand, not drawn.
    expect(g.state.seats[0]?.cardsDrawnThisTurn).toBe(0);
    g.expect.invariants();
  });

  test('the other players keep their own hands and libraries (three seats)', () => {
    const g = game(['Grizzly Bears'], ['Forest', 'Plains'], 3);
    expect(handNames(g, 1)).toEqual(['Swamp']);
    expect(handNames(g, 2)).toEqual(['Mountain']);
    expect(libraryNames(g, 1)).toEqual(['Plains', 'Plains']);
    expect(libraryNames(g, 2)).toEqual(['Plains', 'Plains']);
    g.expect.invariants();
  });

  test('an empty library still exchanges: the hand goes to the library and the hand is empty (CR 701.12f)', () => {
    const g = game(['Grizzly Bears', 'Mountain'], []);
    expect(handNames(g)).toEqual([]);
    expect(libraryNames(g).sort()).toEqual(['Grizzly Bears', 'Mountain']);
    g.expect.invariants();
  });

  test('an empty hand still exchanges: the whole library comes to the hand', () => {
    const g = game([], ['Forest', 'Plains']);
    expect(handNames(g).sort()).toEqual(['Forest', 'Plains']);
    expect(libraryNames(g)).toEqual([]);
    g.expect.invariants();
  });

  test('the opponent sees neither the new hand nor the library (CR 401.1, 402.3)', () => {
    const g = game(['Mountain'], ['Grizzly Bears', 'Forest']);
    expect(JSON.stringify(getView(g.state, 1))).not.toContain('Grizzly Bears');
  });
});
