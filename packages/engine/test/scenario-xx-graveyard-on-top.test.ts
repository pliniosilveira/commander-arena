// "Put N cards from your graveyard on top of your library in any order" (Stillness in Motion): the controller chooses cards of their own graveyard, the first chosen ends up on top.
// Pins: CR 401.4 (cards put on top at once are arranged by their owner), CR 404.1 (graveyard), CR 400.7 (a card moved is a new object), CR 608.2d (the player chooses).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-library.ts); the cards in the zones are basic lands and real fixtures.
import { describe, expect, test } from 'vitest';
import {
  type Action,
  applyAction,
  SUPPORTED_FEATURES,
  syntheticCard,
  validateCard,
} from '../src/index';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';
import { castAndResolve, graveyardNames, libraryNames } from './scry-helpers';

const CARD = 'SYNTHETIC Rebuild Two';

function game(graveyard: string[], handCard = 'Forest') {
  let b = scenario().seat(0).hand(CARD).hand(handCard, { label: 'h' }).pool('U');
  for (const [i, name] of graveyard.entries()) b = b.graveyard(name, { label: `g${i}` });
  return b.library('Swamp').library('Mountain').seat(1).library('Serra Angel').build();
}

describe('put two cards from your graveyard on top of your library in any order', () => {
  test('the effect kind is supported and the fixture is valid', () => {
    expect(SUPPORTED_FEATURES.effectKinds).toContain('putFromGraveyardOnTop');
    expect(validateCard(syntheticCard(CARD))).toEqual([]);
  });

  test('asks for exactly two cards of the graveyard (not the hand), which are public', () => {
    const g = game(['Plains', 'Island', 'Grizzly Bears']);
    castAndResolve(g, CARD);
    g.expect.pending('chooseCards', 0);
    const d = chooseCardsDecision(g);
    expect(d.purpose).toBe('putOnTop');
    expect(d.zone).toBe('graveyard');
    expect(d.min).toBe(2);
    expect(d.max).toBe(2);
    expect(d.legal).toEqual(g.state.seats[0]?.graveyard);
    expect(d.legal).not.toContain(g.id('h'));
    expect(d.prompt).toContain('graveyard');
  });

  test('the first card chosen ends up on top, the second under it, and the library below is untouched', () => {
    const g = game(['Plains', 'Island', 'Grizzly Bears']);
    castAndResolve(g, CARD);
    const mark = g.mark();
    g.act(0).chooseCards('g2', 'g0');
    expect(libraryNames(g)).toEqual(['Grizzly Bears', 'Plains', 'Swamp', 'Mountain']);
    expect(graveyardNames(g).sort()).toEqual(['Island', CARD]);
    const moved = g
      .eventsSince(mark)
      .filter((e) => e.kind === 'zoneChanged' && e.toZone === 'library');
    expect(moved.map((e) => (e.kind === 'zoneChanged' ? e.fromZone : ''))).toEqual([
      'graveyard',
      'graveyard',
    ]);
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('the other order gives the other library order', () => {
    const g = game(['Plains', 'Island', 'Grizzly Bears']);
    castAndResolve(g, CARD);
    g.act(0).chooseCards('g0', 'g2');
    expect(libraryNames(g)).toEqual(['Plains', 'Grizzly Bears', 'Swamp', 'Mountain']);
  });

  test('an answer with one card, a card twice, or a card of the hand is refused', () => {
    const g = game(['Plains', 'Island', 'Grizzly Bears']);
    castAndResolve(g, CARD);
    const answer = (...labels: string[]): Action => ({
      kind: 'chooseCards',
      objects: labels.map((l) => g.id(l)),
    });
    expect(g.act(0).try.action(answer('g0')).ok).toBe(false);
    expect(g.act(0).try.action(answer('g0', 'g0')).ok).toBe(false);
    expect(g.act(0).try.action(answer('g0', 'h')).ok).toBe(false);
    g.expect.pending('chooseCards', 0);
  });

  test('lists every ordered pair and accepts each', () => {
    const g = game(['Plains', 'Island', 'Grizzly Bears']);
    castAndResolve(g, CARD);
    const listed = g.legalActions(0).filter((a: Action) => a.kind === 'chooseCards');
    expect(listed).toHaveLength(6);
    for (const action of listed) {
      expect(applyAction(g.state, 0, action).ok, JSON.stringify(action)).toBe(true);
    }
  });

  test('with one other card in the graveyard it goes back with no question; with none, nothing happens', () => {
    const one = game(['Plains']);
    castAndResolve(one, CARD);
    one.expect.pending('priority', 0);
    expect(libraryNames(one)).toEqual(['Plains', 'Swamp', 'Mountain']);
    const none = game([]);
    castAndResolve(none, CARD);
    none.expect.pending('priority', 0);
    expect(libraryNames(none)).toEqual(['Swamp', 'Mountain']);
  });
});
