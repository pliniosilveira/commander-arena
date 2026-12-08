// "Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one." (the From Cute to Brute deck, group C: `putFromHandOnBottom` with `anyNumber`,
// then a `draw` of the sum of `movedCount` and 1).
// Pins: CR 401.4 (cards put on the bottom of a library at once: the owner chooses the order, hidden), CR 608.2d (the player chooses how many, none included), CR 608.2c ("that many" is
// the cards put), CR 121.1 (draw), CR 119.1 and 104.3c are not involved (a library big enough).
// Cards: a SYNTHETIC sorcery of this file, the real basic lands and Grizzly Bears.
import { describe, expect, test } from 'vitest';
import { getView } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { chooseCardsDecision } from './pending-helpers';
import { handNames, libraryNames } from './scry-helpers';

const SPELL = 'SYNTHETIC Wheel Down';

const spell = singleFaceCard({
  name: SPELL,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'putFromHandOnBottom', anyNumber: true },
        {
          kind: 'draw',
          player: { kind: 'you' },
          count: { kind: 'sum', of: [{ kind: 'movedCount' }, 1] },
        },
      ],
    },
  },
});

const game = (hand: readonly string[], seats: 2 | 3 = 2) => {
  let b = scenario({ seats })
    .define(spell)
    .seat(0)
    .hand(SPELL, ...hand)
    .battlefield('Island')
    .library('Forest', 'Plains', 'Swamp', 'Mountain', 'Island', 'Forest');
  b = b.seat(1).library('Plains', 'Plains');
  if (seats === 3) b = b.seat(2).library('Plains', 'Plains');
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(SPELL, { pay: true });
  g.passAll();
  return g;
};

describe('put any number of cards from your hand on the bottom, then draw that many plus one', () => {
  test('the player may choose none up to every card of the hand, and the order of the answer is hidden', () => {
    const g = game(['Plains', 'Grizzly Bears']);
    const d = chooseCardsDecision(g);
    expect(d.purpose).toBe('putOnTop');
    expect(d.min).toBe(0);
    expect(d.max).toBe(2);
    expect(d.reveal).toBe(false);
    expect(d.to).toBe('bottom');
    expect(JSON.stringify(getView(g.state, 1))).not.toContain('Grizzly Bears');
  });

  test('two cards put on the bottom: the first chosen ends deepest, and three cards are drawn', () => {
    const g = game(['Plains', 'Grizzly Bears']);
    g.act(0).chooseCards(g.id({ name: 'Plains', seat: 0, zone: 'hand' }), g.id('Grizzly Bears'));
    // The bottom of the library: Plains deepest, then Grizzly Bears, above the six cards that were there.
    expect(libraryNames(g).slice(-2)).toEqual(['Grizzly Bears', 'Plains']);
    // Three cards are drawn from the top (Forest, Plains, Swamp) of the library: two put, plus one.
    expect(handNames(g).sort()).toEqual(['Forest', 'Plains', 'Swamp']);
    g.expect.invariants();
  });

  test('none put: one card is drawn', () => {
    const g = game(['Plains', 'Grizzly Bears']);
    g.act(0).chooseCards();
    expect(handNames(g).sort()).toEqual(['Forest', 'Grizzly Bears', 'Plains']);
    expect(libraryNames(g)).toHaveLength(5);
    g.expect.invariants();
  });

  test('an empty hand has nothing to put: one card is drawn without a question', () => {
    const g = game([]);
    g.expect.pending('priority', 0);
    expect(handNames(g)).toEqual(['Forest']);
  });

  test('a hand of one card is still asked about, and puts it when chosen', () => {
    const g = game(['Grizzly Bears']);
    const d = chooseCardsDecision(g);
    expect(d.min).toBe(0);
    g.act(0).chooseCards(g.id('Grizzly Bears'));
    expect(handNames(g).sort()).toEqual(['Forest', 'Plains']);
    expect(libraryNames(g).at(-1)).toBe('Grizzly Bears');
  });

  test('in a game of three seats the controller alone is asked', () => {
    const g = game(['Plains'], 3);
    expect(chooseCardsDecision(g).seat).toBe(0);
    g.act(0).chooseCards(g.id({ name: 'Plains', seat: 0, zone: 'hand' }));
    expect(handNames(g)).toHaveLength(2);
    g.expect.invariants();
  });
});
