// "Whenever ~ deals combat damage to a player, look at the top two cards of your library, then exile them face down. Then you may cast a Hero or noncreature spell from among cards exiled
// with ~ without paying its mana cost." (Scarlet Witch, Chaotic Avenger; the SYNTHETIC Chaos Witch of src/cards/fixtures/synthetic-avengers-triggers.ts is its twin). Pins: CR 406.3
// (face-down exile; the controller looked at the cards), CR 607.2a (the cards exiled with the permanent), CR 608.2g and 118.9 (cast during resolution without paying the mana cost),
// CR 400.7 (a card in a new zone is a new object).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const WITCH = 'SYNTHETIC Chaos Witch';
const AUTOMATON = 'SYNTHETIC Returning Automaton'; // an artifact creature with the subtype Hero
const BEARS = 'Grizzly Bears'; // a creature that is no Hero
const RING = 'Sol Ring'; // a noncreature spell
const ISLAND = 'Island';

test('the card is valid', () => {
  expect(validateCard(syntheticCard(WITCH))).toEqual([]);
});

const board = (top: readonly string[], seats = 2) => {
  const b = scenario({ seats })
    .define(syntheticCard(WITCH))
    .define(syntheticCard(AUTOMATON))
    .seat(0)
    .library(...top, ...Array.from({ length: 6 }, () => ISLAND))
    .battlefield(WITCH, { label: 'witch' })
    .seat(1)
    .library(...Array.from({ length: 6 }, () => ISLAND));
  return (seats === 3 ? b.seat(2).library(...Array.from({ length: 6 }, () => ISLAND)) : b)
    .at('beginningOfCombat', { active: 0 })
    .build();
};

/** The Witch attacks and connects: the trigger is on the stack and resolves, up to the first question. */
const connect = (g: ReturnType<typeof board>) => {
  g.passAll();
  g.act(0).attack('witch', { player: 1 });
  g.advanceTo('combatDamage');
};

/** The cards the controller is asked to cast from, by name. */
const offered = (g: ReturnType<typeof board>) => {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
  return [...d.legal];
};

describe('look at two cards, exile them face down, cast one for free', () => {
  test('a noncreature spell is cast for free; a creature that is no Hero is not offered and stays exiled', () => {
    const g = board([RING, BEARS]);
    connect(g);
    g.passAll();
    expect(offered(g)).toEqual([g.id({ name: RING, zone: 'exile' })]);
    g.act(0).chooseCards({ name: RING, zone: 'exile', seat: 0 });
    g.passAll();
    g.expect.zone(RING, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('a Hero creature spell is offered (CR 205.3m: the subtype), a plain creature is not', () => {
    const g = board([AUTOMATON, BEARS]);
    connect(g);
    g.passAll();
    expect(offered(g)).toEqual([g.id({ name: AUTOMATON, zone: 'exile' })]);
    g.act(0).chooseCards({ name: AUTOMATON, zone: 'exile', seat: 0 });
    g.passAll();
    g.expect.zone(AUTOMATON, 'battlefield', { seat: 0 });
  });

  test('the player may decline: the cards stay exiled with the Witch', () => {
    const g = board([RING, BEARS]);
    connect(g);
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(RING, 'exile', { seat: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    const witch = g.object({ name: WITCH, zone: 'battlefield' });
    expect(witch.linkedExile).toHaveLength(2);
  });

  test('nothing castable (a plain creature and a land): both are exiled and nothing is asked', () => {
    const g = board([BEARS, ISLAND]);
    connect(g);
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(ISLAND, 'exile', { seat: 0, count: 1 });
  });

  test('the cards are exiled with the Witch, so a later hit offers the earlier ones again (CR 607.2a)', () => {
    const g = board([RING, BEARS]);
    connect(g);
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    const witch = g.object({ name: WITCH, zone: 'battlefield' });
    expect(witch.linkedExile).toHaveLength(2);
  });

  test('the same at a table of three players', () => {
    const g = board([RING, BEARS], 3);
    g.passAll();
    g.act(0).attack('witch', { player: 2 });
    g.advanceTo('combatDamage');
    g.passAll();
    expect(offered(g)).toEqual([g.id({ name: RING, zone: 'exile' })]);
    g.act(0).chooseCards({ name: RING, zone: 'exile', seat: 0 });
    g.passAll();
    g.expect.zone(RING, 'battlefield', { seat: 0 });
  });
});
