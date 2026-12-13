// Aetherspouts (Prismari Performance deck, group D): "For each attacking creature, its owner puts it on their choice of the top or bottom of their library." The card text is the Oracle
// text the deck support issue gave (the card is not in this branch's golden corpus). It goes through the grammar with no override and is played through applyAction with three seats
// and attackers whose owners differ from their controller (CR 108.3, 401.4: the OWNER chooses; the owners choose in turn order starting with the active player, the ruling of 2014-07-18).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const SPOUTS = parsed(
  'Aetherspouts',
  'Instant',
  'For each attacking creature, its owner puts it on their choice of the top or bottom of their library.',
  { manaCost: '{3}{U}{U}' },
);
const creature = (name: string) =>
  parsed(name, 'Creature — Wall', '', { manaCost: '{1}', power: '1', toughness: '1' });
const A = creature('SYNTHETIC Wall A');
const B = creature('SYNTHETIC Wall B');
const C = creature('SYNTHETIC Wall C');
const D = creature('SYNTHETIC Wall D');
const FILLER = Array.from({ length: 10 }, () => 'Plains');
const TOP = 'on top of your library';
const BOTTOM = 'on the bottom of your library';

describe('Aetherspouts reads as the engine node', () => {
  test('valid and a group, not a target', () => {
    expect(validateCard(SPOUTS)).toEqual([]);
    const json = JSON.stringify(SPOUTS.faces);
    expect(json).toContain('"kind":"ownerPutsOnLibrary"');
    expect(json).not.toContain('"kind":"targets"');
  });
});

/** Seat 0 attacks seat 2 with A (owned and controlled by 0), B (owned by 1) and C (owned by 2); seat 1 holds Aetherspouts. D is an idle creature of seat 1. */
function inCombat(seats: 3 | 4 = 3) {
  let b = scenario({ seats })
    .define(SPOUTS)
    .define(A)
    .define(B)
    .define(C)
    .define(D)
    .seat(0)
    .library(...FILLER)
    .battlefield(A.name);
  b = b
    .seat(1)
    .library(...FILLER)
    .hand('Aetherspouts')
    .battlefield('Island', 'Island', 'Island', 'Island', 'Island', D.name)
    .battlefield(B.name, { controller: 0 });
  b = b
    .seat(2)
    .library(...FILLER)
    .battlefield(C.name, { controller: 0 });
  if (seats === 4) b = b.seat(3).library(...FILLER);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack([A.name, B.name, C.name], { player: 2 });
  return g;
}
type Game = ReturnType<typeof inCombat>;
const topOf = (g: Game, seat: 0 | 1 | 2 | 3) => g.state.seats[seat]?.library[0];
const bottomOf = (g: Game, seat: 0 | 1 | 2 | 3) => g.state.seats[seat]?.library.at(-1);

describe('Aetherspouts (CR 108.3, 401.4)', () => {
  test('the order of asking is turn order, not the order the creatures were created in', () => {
    // Seat 2 is declared first, so its creature has the lowest object id.
    const g = scenario({ seats: 3 })
      .define(SPOUTS)
      .define(A)
      .define(C)
      .seat(2)
      .library(...FILLER)
      .battlefield(C.name, { controller: 0 })
      .seat(1)
      .library(...FILLER)
      .hand('Aetherspouts')
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .seat(0)
      .library(...FILLER)
      .battlefield(A.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([A.name, C.name], { player: 1 });
    g.act(0).pass();
    g.act(1).cast('Aetherspouts', { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption(TOP);
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption(TOP);
    g.expect.invariants();
  });

  test('each owner, not the caster or the controller, chooses; the active player first, then turn order', () => {
    const g = inCombat();
    g.act(0).pass();
    g.act(1).cast('Aetherspouts', { pay: true });
    g.passAll();
    // Seat 0 owns A: it is asked first, although seat 1 cast the spell and seat 0 controls all three.
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption(TOP);
    g.expect.pending('chooseOption', 1);
    g.act(1).chooseOption(BOTTOM);
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption(TOP);
    expect(topOf(g, 0)).toBe(g.id({ name: A.name, zone: 'library', seat: 0 }));
    expect(bottomOf(g, 1)).toBe(g.id({ name: B.name, zone: 'library', seat: 1 }));
    expect(topOf(g, 2)).toBe(g.id({ name: C.name, zone: 'library', seat: 2 }));
    // The creature that was not attacking stays where it is.
    g.expect.zone(D.name, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('each creature goes to the library of its owner, not of its controller', () => {
    const g = inCombat();
    g.act(0).pass();
    g.act(1).cast('Aetherspouts', { pay: true });
    g.passAll();
    g.act(0).chooseOption(BOTTOM);
    g.act(1).chooseOption(BOTTOM);
    g.act(2).chooseOption(BOTTOM);
    g.expect.zone(A.name, 'library', { seat: 0 });
    g.expect.zone(B.name, 'library', { seat: 1 });
    g.expect.zone(C.name, 'library', { seat: 2 });
    g.expect.invariants();
  });

  test('four seats: an owner who is not attacked and not the caster is asked last, in turn order', () => {
    const g = inCombat(4);
    g.act(0).pass();
    g.act(1).cast('Aetherspouts', { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption(TOP);
    g.expect.pending('chooseOption', 1);
    g.act(1).chooseOption(TOP);
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption(BOTTOM);
    expect(bottomOf(g, 2)).toBe(g.id({ name: C.name, zone: 'library', seat: 2 }));
    g.expect.invariants();
  });

  test('with no attacking creature nothing happens and nobody is asked', () => {
    const g = scenario({ seats: 3 })
      .define(SPOUTS)
      .define(A)
      .seat(0)
      .library(...FILLER)
      .battlefield(A.name)
      .seat(1)
      .library(...FILLER)
      .hand('Aetherspouts')
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast('Aetherspouts', { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    g.expect.zone(A.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Aetherspouts: an owner of two attackers orders them (CR 401.4, ruling 2014-07-18)', () => {
  const B2 = creature('SYNTHETIC Wall B2');
  /** Four seats. Seat 0 attacks with its own A and seat 1's B and B2 (two cards of one owner) and seat 2's C; seat 1 casts the spell. */
  const table = () => {
    const g = scenario({ seats: 4 })
      .define(SPOUTS)
      .define(A)
      .define(B)
      .define(B2)
      .define(C)
      .seat(0)
      .library(...FILLER)
      .battlefield(A.name)
      .seat(1)
      .library(...FILLER)
      .hand('Aetherspouts')
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .battlefield(B.name, { controller: 0 })
      .battlefield(B2.name, { controller: 0 })
      .seat(2)
      .library(...FILLER)
      .battlefield(C.name, { controller: 0 })
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([A.name, B.name, B2.name, C.name], { player: 3 });
    g.act(0).pass();
    g.act(1).cast('Aetherspouts', { pay: true });
    g.passAll();
    g.act(0).chooseOption(TOP);
    return g;
  };

  test('both on top: the owner chooses which is the top card, and nobody else is asked', () => {
    const g = table();
    g.act(1).chooseOption(TOP);
    g.act(1).chooseOption(TOP);
    g.act(2).chooseOption(TOP);
    g.expect.pending('arrangeCards', 1);
    const d = g.state.pending;
    if (d?.kind !== 'arrangeCards') throw new Error('expected an arrangeCards decision');
    expect(d.cards).toHaveLength(2);
    const [first, second] = d.cards;
    g.choose({ kind: 'arrangeCards', top: [second as never, first as never], other: [] });
    expect(g.state.seats[1]?.library.slice(0, 2)).toEqual([second, first]);
    expect(g.state.pending?.kind).not.toBe('arrangeCards');
    g.expect.invariants();
  });

  test('both on the bottom: the owner chooses the order, the last is the bottom card', () => {
    const g = table();
    g.act(1).chooseOption(BOTTOM);
    g.act(1).chooseOption(BOTTOM);
    g.act(2).chooseOption(BOTTOM);
    g.expect.pending('arrangeCards', 1);
    const d = g.state.pending;
    if (d?.kind !== 'arrangeCards') throw new Error('expected an arrangeCards decision');
    const [first, second] = d.cards;
    g.choose({ kind: 'arrangeCards', top: [], other: [first as never, second as never] });
    expect(g.state.seats[1]?.library.slice(-2)).toEqual([first, second]);
    g.expect.invariants();
  });

  test('one on each end needs no order, and a single card of another owner is never asked', () => {
    const g = table();
    g.act(1).chooseOption(TOP);
    g.act(1).chooseOption(BOTTOM);
    g.act(2).chooseOption(TOP);
    expect(g.state.pending?.kind).not.toBe('arrangeCards');
    g.expect.invariants();
  });
});
