// Breed Lethality deck, Ancient Excavation, read from its real Oracle text and run by the engine.
// "Draw cards equal to the number of cards in your hand, then discard a card for each card drawn this way. / Basic landcycling {2}"
// Pins: CR 121.1 (drawing), CR 701.9 (discard), CR 608.2c (an instruction counts what the one before it did). The CR text file was not
// available when this was written: only rules the code already cites are used.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const EXCAVATION = real('Ancient Excavation');

describe('the parsed spell', () => {
  test('draws the hand size, then discards as many as the draw really drew', () => {
    const face = EXCAVATION.faces[0];
    expect(JSON.stringify(face?.spell)).toContain('"cardsDrawn"');
    expect(face?.abilities[0]).toMatchObject({
      kind: 'keyword',
      keyword: { kind: 'typecycling', filter: { types: ['land'], supertypes: ['basic'] } },
    });
  });
});

const hand = (g: ScenarioGame, seat: 0 | 1 | 2 = 0) => g.state.seats[seat]?.hand.length ?? 0;
const yard = (g: ScenarioGame, seat: 0 | 1 | 2 = 0) => g.state.seats[seat]?.graveyard.length ?? 0;

function build(libraryCards: number) {
  return scenario()
    .define(EXCAVATION)
    .seat(0)
    .battlefield('Island', { count: 2 })
    .battlefield('Swamp', { count: 2 })
    .hand(EXCAVATION.name)
    .hand('Grizzly Bears')
    .hand('Mountain')
    .hand('Plains')
    .library('Forest', { count: libraryCards })
    .seat(1)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('Ancient Excavation', () => {
  test('a library deep enough: draw the hand size, discard as many (CR 608.2c)', () => {
    const g = build(10);
    g.act(0).cast(EXCAVATION.name, { pay: true });
    expect(hand(g)).toBe(3);
    g.passAll();
    expect(hand(g)).toBe(6);
    expect(g.state.pending).toMatchObject({
      kind: 'chooseCards',
      seat: 0,
      purpose: 'discard',
      min: 3,
      max: 3,
    });
    g.act(0).chooseCards('Grizzly Bears', 'Mountain', 'Plains');
    expect(hand(g)).toBe(3);
    expect(yard(g)).toBe(4);
    g.expect.invariants();
  });

  test('a library of one card: only one card is drawn, so only one is discarded', () => {
    const g = build(1);
    g.act(0).cast(EXCAVATION.name, { pay: true });
    g.passAll();
    expect(hand(g)).toBe(4);
    expect(g.state.pending).toMatchObject({
      kind: 'chooseCards',
      seat: 0,
      purpose: 'discard',
      min: 1,
      max: 1,
    });
    g.act(0).chooseCards('Plains');
    expect(hand(g)).toBe(3);
    expect(yard(g)).toBe(2);
    g.expect.invariants();
  });
});
