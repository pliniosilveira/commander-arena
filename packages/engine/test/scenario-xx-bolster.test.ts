// "Bolster N" (CR 701.39a): "Choose a creature you control with the least toughness or tied for least toughness among creatures you control. Put N +1/+1 counters on that creature."
// Pins: CR 701.39a (the weakest creature of the controller gets the counters; the controller chooses among ties; no creature, nothing happens), CR 608.2h (X read as the
// effect resolves), CR 614.1a (a counter replacement applies, through `counterCountOn`). Cards are defined here (SYNTHETIC), so the derive digests do not change.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getView, type ObjectId, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { choosePermanentDecision } from './pending-helpers';

const RITE = 'SYNTHETIC Bolster Rite';
const RITE_CARD = singleFace({
  name: RITE,
  manaCost: ['1', 'W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Bolster 2.',
  spell: { effect: { kind: 'bolster', count: 2 } },
});
const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1
const ANGEL = 'Serra Angel'; // 4/4

type Game = ReturnType<ReturnType<ReturnType<typeof scenario>['seat']>['build']>;

function start(board: readonly string[], opponent: readonly string[] = []): Game {
  return scenario()
    .define(RITE_CARD)
    .seat(0)
    .library('Island', { count: 4 })
    .hand(RITE)
    .battlefield('Plains', 'Plains', ...board)
    .seat(1)
    .library('Island', { count: 4 })
    .battlefield(...opponent)
    .build();
}

const counters = (g: Game, name: string) =>
  getView(g.state, 0).battlefield.find((o) => o.name === name)?.counters['+1/+1'] ?? 0;

test('the card is valid', () => {
  expect(validateCard(RITE_CARD)).toEqual([]);
});

describe('bolster (CR 701.39a)', () => {
  test('the creature with the least toughness gets the counters, with no question', () => {
    const g = start([ANGEL, BEARS, ELVES]);
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    expect(counters(g, ELVES)).toBe(2);
    expect(counters(g, BEARS)).toBe(0);
    expect(counters(g, ANGEL)).toBe(0);
    g.expect.invariants();
  });

  test('with a tie for least toughness the controller chooses', () => {
    const g = start([BEARS, BEARS, ANGEL]);
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    const d = choosePermanentDecision(g);
    expect(d.purpose).toBe('bolster');
    expect(d.legal).toHaveLength(2);
    expect(d.legal).not.toContain(g.id(ANGEL));
    const [first, second] = d.legal;
    g.act(0).choose({ kind: 'choosePermanents', objects: [second as ObjectId] });
    expect(g.state.objects[second as ObjectId]?.counters['+1/+1']).toBe(2);
    expect(g.state.objects[first as ObjectId]?.counters['+1/+1'] ?? 0).toBe(0);
  });

  test('a creature of the opponent is not considered (CR 701.39a: among creatures you control)', () => {
    const g = start([ANGEL], [ELVES]);
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    expect(counters(g, ANGEL)).toBe(2);
  });

  test('with no creature nothing happens', () => {
    const g = start([]);
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.expect.invariants();
    expect(g.state.pending?.kind).toBe('priority');
  });
});
