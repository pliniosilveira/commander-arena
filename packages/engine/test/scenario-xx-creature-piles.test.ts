// "Each opponent separates the creatures they control into two piles. For each opponent, you choose one of their piles. Each opponent sacrifices the creatures in their chosen pile." (CR 700.3,
// 701.21, 101.4): every opponent separates (the active player first), the controller then chooses a pile for each, and each opponent sacrifices their chosen pile. Two, three and four seats.
// The card is SYNTHETIC; the real card is played in packages/cards/test/convert-grammar-engine-maestros-g3.test.ts.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const FILLER = Array.from({ length: 12 }, () => 'Plains');

const EXAMPLE = singleFace({
  name: 'SYNTHETIC Example',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC: describes what the AST does.',
  spell: { effect: { kind: 'opponentsSacrificePile' } },
});

const bear = (name: string) =>
  singleFace({
    name,
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC: a vanilla body.',
  });
const A1 = bear('SYNTHETIC Bear A1');
const A2 = bear('SYNTHETIC Bear A2');
const B1 = bear('SYNTHETIC Bear B1');
const B2 = bear('SYNTHETIC Bear B2');
const C1 = bear('SYNTHETIC Bear C1');
const MINE = bear('SYNTHETIC Bear Mine');
const ALL = [EXAMPLE, A1, A2, B1, B2, C1, MINE];

function table(seats: 2 | 3 | 4, board: Readonly<Record<number, readonly string[]>>): ScenarioGame {
  let b = scenario({ seats });
  for (const card of ALL) b = b.define(card);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat)
      .life(20)
      .hand(...(seat === 0 ? [EXAMPLE.name] : []))
      .battlefield(...(board[seat] ?? []), ...(seat === 0 ? ['Swamp'] : []))
      .library(...FILLER);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

const alive = (g: ScenarioGame, name: string, seat: number) =>
  g.find({ name, zone: 'battlefield', seat }).length;

describe('each opponent separates their creatures, you choose a pile, they sacrifice it', () => {
  test('the card is valid', () => expect(validateCard(EXAMPLE)).toEqual([]));

  test('two seats: the opponent makes the piles, the caster picks pile 2, the creatures of pile 2 are sacrificed', () => {
    const g = table(2, { 0: [MINE.name], 1: [A1.name, A2.name] });
    g.act(0).cast(EXAMPLE.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 1);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards' || d.purpose !== 'separate') throw new Error('no separation');
    expect(d.zone).toBe('battlefield');
    expect(d.legal).toHaveLength(2);
    expect(d.min).toBe(0);
    g.act(1).chooseCards({ name: A1.name, seat: 1 }); // pile 1 = A1, pile 2 = A2
    g.expect.pending('chooseOption', 0);
    const p = g.state.pending;
    if (p?.kind !== 'chooseOption' || p.purpose !== 'pile') throw new Error('no pile choice');
    expect(p.piles?.zone).toBe('battlefield');
    expect(p.piles?.first).toHaveLength(1);
    expect(p.piles?.second).toHaveLength(1);
    g.act(0).chooseOption('pile2');
    expect(alive(g, A1.name, 1)).toBe(1);
    expect(alive(g, A2.name, 1)).toBe(0);
    g.expect.zone(A2.name, 'graveyard', { seat: 1 });
    // The caster's own creature is not part of it.
    expect(alive(g, MINE.name, 0)).toBe(1);
    g.expect.invariants();
  });

  test('a pile may be empty: all creatures in pile 1, the caster picks pile 1, all are sacrificed; picking the empty pile 2 sacrifices none', () => {
    for (const [pick, left] of [
      ['pile1', 0],
      ['pile2', 2],
    ] as const) {
      const g = table(2, { 1: [A1.name, A2.name] });
      g.act(0).cast(EXAMPLE.name, { pay: true });
      g.passAll();
      g.act(1).chooseCards({ name: A1.name, seat: 1 }, { name: A2.name, seat: 1 });
      g.act(0).chooseOption(pick);
      expect(alive(g, A1.name, 1) + alive(g, A2.name, 1)).toBe(left);
    }
  });

  test('four seats: each opponent separates in turn order, then the caster picks one pile for each; an opponent with no creature is not asked', () => {
    const g = table(4, { 1: [A1.name, A2.name], 2: [], 3: [B1.name, B2.name, C1.name] });
    g.act(0).cast(EXAMPLE.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards({ name: A1.name, seat: 1 });
    // seat 2 has no creature: seat 3 separates next.
    g.expect.pending('chooseCards', 3);
    g.act(3).chooseCards({ name: B1.name, seat: 3 }, { name: B2.name, seat: 3 });
    // The caster chooses for seat 1 first, then for seat 3.
    g.expect.pending('chooseOption', 0);
    const p1 = g.state.pending;
    if (p1?.kind !== 'chooseOption' || p1.piles === undefined) throw new Error('no pile choice');
    expect(p1.piles.separator).toBe(1);
    g.act(0).chooseOption('pile1'); // A1 goes
    g.expect.pending('chooseOption', 0);
    const p3 = g.state.pending;
    if (p3?.kind !== 'chooseOption' || p3.piles === undefined) throw new Error('no pile choice');
    expect(p3.piles.separator).toBe(3);
    g.act(0).chooseOption('pile2'); // C1 goes
    expect(alive(g, A1.name, 1)).toBe(0);
    expect(alive(g, A2.name, 1)).toBe(1);
    expect(alive(g, B1.name, 3)).toBe(1);
    expect(alive(g, B2.name, 3)).toBe(1);
    expect(alive(g, C1.name, 3)).toBe(0);
    g.expect.invariants();
  });

  test('with no opponent creature at all nothing is asked', () => {
    const g = table(3, { 0: [MINE.name] });
    g.act(0).cast(EXAMPLE.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(alive(g, MINE.name, 0)).toBe(1);
  });
});
