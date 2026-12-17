// "Reveal the top cards of your library. Starting with the next opponent in turn order, each opponent chooses a different nonland card from among them. Put the chosen cards into your
// hand and the rest on the bottom of your library in a random order." (the effect `revealOpponentsChoose`; Manifold Insights).
// Pins: CR 101.4 (the opponents choose in turn order, starting with the one after the controller), CR 701.20 (the cards are revealed and stay in the library while chosen from),
// CR 608.2d (each choice is made as the effect resolves), CR 401.4 (the rest go to the bottom of the library).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-piles.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const CARD = 'SYNTHETIC Opponents Choose';

/** Three seats; seat 0's library is a (Bears), L (Forest), b (Spider), c (Angel), d (Bolt) then two Plains. */
function game(seats: 2 | 3 | 4 = 3) {
  const b = scenario({ seats })
    .seat(0)
    .hand(CARD)
    .battlefield('Island', 'Island', 'Island')
    .library('Grizzly Bears', { label: 'a' })
    .library('Forest', { label: 'L' })
    .library('Giant Spider', { label: 'b' })
    .library('Serra Angel', { label: 'c' })
    .library('Lightning Bolt', { label: 'd' })
    .library('Plains', 'Plains');
  for (let s = 1; s < seats; s++) b.seat(s as 1 | 2 | 3).library('Island', 'Island');
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

function cast(g: ScenarioGame): ScenarioGame {
  g.act(0).cast(CARD, { pay: true });
  g.passAll();
  return g;
}

const zoneOf = (g: ScenarioGame, label: string) => g.state.objects[g.id(label)]?.zone;

describe('each opponent chooses a different nonland card, in turn order', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(CARD))).toEqual([]);
  });

  test('the next opponent chooses first, among the nonland cards, which stay in the library', () => {
    const g = cast(game());
    const d = chooseCardsDecision(g);
    expect(d.seat).toBe(1);
    expect(d.purpose).toBe('opponentChoice');
    expect(d.zone).toBe('library');
    expect(d.receiver).toBe(0);
    expect(d.min).toBe(1);
    expect(d.max).toBe(1);
    expect(d.legal).toEqual(['a', 'b', 'c', 'd'].map((l) => g.id(l)));
    for (const l of ['a', 'L', 'b', 'c', 'd']) expect(zoneOf(g, l)).toBe('library');
    g.expect.invariants();
  });

  test('the second opponent cannot choose the card the first chose; the chosen cards go to the hand, the rest to the bottom', () => {
    const g = cast(game());
    g.act(1).chooseCards('c');
    const d = chooseCardsDecision(g);
    expect(d.seat).toBe(2);
    expect(d.legal).toEqual(['a', 'b', 'd'].map((l) => g.id(l)));
    expect(() => g.act(2).chooseCards('c')).toThrow();
    g.act(2).chooseCards('a');
    expect(zoneOf(g, 'c')).toBe('hand');
    expect(zoneOf(g, 'a')).toBe('hand');
    for (const l of ['L', 'b', 'd']) expect(zoneOf(g, l)).toBe('library');
    g.expect.handSize(0, 2);
    // The three cards left (and the land) are at the bottom: the two Plains stay on top of them.
    g.expect.librarySize(0, 5);
    const library = g.state.seats[0]?.library ?? [];
    for (const l of ['L', 'b', 'd']) expect(library.slice(2)).toContain(g.id(l));
    g.expect.invariants();
  });

  test('with one opponent, only that opponent chooses, one card', () => {
    const g = cast(game(2));
    expect(chooseCardsDecision(g).seat).toBe(1);
    g.act(1).chooseCards('b');
    expect(zoneOf(g, 'b')).toBe('hand');
    g.expect.handSize(0, 1);
    g.expect.pending('priority', 0);
  });

  test('turn order starts after the controller, not at seat 0', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library('Island', 'Island')
      .seat(1)
      .hand(CARD)
      .battlefield('Island', 'Island', 'Island')
      .library('Grizzly Bears', { label: 'a' })
      .library('Giant Spider', { label: 'b' })
      .seat(2)
      .library('Island', 'Island')
      .at('precombatMain', { active: 1, turn: 1 })
      .build();
    g.act(1).cast(CARD, { pay: true });
    g.passAll();
    expect(chooseCardsDecision(g).seat).toBe(2);
  });

  test('an opponent with no card left to choose is not asked', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(CARD)
      .battlefield('Island', 'Island', 'Island')
      .library('Grizzly Bears', { label: 'a' })
      .library('Forest', 'Forest', 'Forest', 'Forest', 'Plains', 'Plains')
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(CARD, { pay: true });
    g.passAll();
    // One nonland card: the first opponent is given no question and the card goes to the hand.
    g.expect.pending('priority', 0);
    expect(zoneOf(g, 'a')).toBe('hand');
  });
});
