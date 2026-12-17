// Brave the Sands: "Each creature you control can block an additional creature each combat." The engine's `canBlockAdditionalCreature` and `canBlockAnyNumberOfCreatures` restrictions of a group.
// Pins: CR 509.1a (a creature blocks one attacker unless an effect lets it block more; each source adds one), CR 509.1b (what a creature can block is read for its own controller's
// attackers: with several defending players, only the attackers aimed at that creature's controller), CR 510.1d (a blocker that blocks several attackers divides its combat damage
// among them, a choice of its own controller, not of the active player), CR 509.1c (the requirements are obeyed as far as a creature that blocks more than one allows).
// Cards: SYNTHETIC enchantments with the static restriction, and the SYNTHETIC vanilla creatures of the engine's fixtures.
import { describe, expect, test } from 'vitest';
import type { Restriction } from '../src/ast/types';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const ONE = 'SYNTHETIC Vanilla 1/1';
const TWO = 'SYNTHETIC Vanilla 2/2';
const THREE = 'SYNTHETIC Vanilla 3/3';
const FIVE = 'SYNTHETIC Guard 5/5';
const GUARD_THREE = 'SYNTHETIC Guard 3/3';
const GUARD_TWO = 'SYNTHETIC Guard 2/2';
const FILLER = Array.from({ length: 12 }, () => 'Island');

const source = (name: string, restriction: Restriction, controller: 'you' | 'opponent' = 'you') =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'restriction',
          subject: { kind: 'filter', filter: { types: ['creature'], controller } },
          restriction,
        },
      },
    ],
  });
const BRAVE = 'SYNTHETIC Brave One';
const BRAVE_TWO = 'SYNTHETIC Brave Two';
const ANY = 'SYNTHETIC Any Number';
const guard = (name: string, power: number, toughness: number) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power,
    toughness,
    oracleText: '',
  });
const guards = [guard(FIVE, 5, 5), guard(GUARD_THREE, 3, 3), guard(GUARD_TWO, 2, 2)];
const braves = [
  source(BRAVE, 'canBlockAdditionalCreature'),
  source(BRAVE_TWO, 'canBlockAdditionalCreature'),
  source(ANY, 'canBlockAnyNumberOfCreatures'),
];

const withCards = (b: ReturnType<typeof scenario>) => {
  let out = b;
  for (const c of [...braves, ...guards]) out = out.define(c);
  return out;
};

/** Two seats: seat 0 attacks with the given creatures, seat 1 holds `defence`, then the blocks are declared by the caller. */
function twoSeats(attackers: readonly string[], defence: readonly string[]) {
  const b = withCards(scenario()).seat(0);
  for (const a of attackers) b.battlefield(a);
  b.library(...FILLER).seat(1);
  for (const d of defence) b.battlefield(d);
  b.library(...FILLER);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers(attackers.map((attacker) => ({ attacker, target: { player: 1 } })));
  g.advanceTo('declareBlockers', { block: false });
  return g;
}

describe('CR 509.1a: can block an additional creature each combat', () => {
  test('without the ability a creature blocks only one attacker', () => {
    const g = twoSeats([ONE, TWO], [FIVE]);
    const r = g.act(1).try.declareBlockers([
      { blocker: FIVE, attacker: ONE },
      { blocker: FIVE, attacker: TWO },
    ]);
    expect(r.ok).toBe(false);
  });

  test('with one source a creature blocks two attackers, and the decision says so', () => {
    const g = twoSeats([ONE, TWO], [FIVE, BRAVE]);
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    expect(d.candidates.find((c) => c.canBlock.length === 2)?.maxBlocks).toBe(2);
    g.act(1).declareBlockers([
      { blocker: FIVE, attacker: ONE },
      { blocker: FIVE, attacker: TWO },
    ]);
    expect(g.state.combat?.attackers.every((a) => a.blocked)).toBe(true);
  });

  test('not a third attacker with one source, but with two sources', () => {
    const attackers = [ONE, TWO, THREE];
    const three = [
      { blocker: FIVE, attacker: ONE },
      { blocker: FIVE, attacker: TWO },
      { blocker: FIVE, attacker: THREE },
    ];
    const one = twoSeats(attackers, [FIVE, BRAVE]);
    expect(one.act(1).try.declareBlockers(three).ok).toBe(false);
    const two = twoSeats(attackers, [FIVE, BRAVE, BRAVE_TWO]);
    expect(two.act(1).try.declareBlockers(three).ok).toBe(true);
  });

  test('"any number of creatures" has no limit', () => {
    const g = twoSeats([ONE, TWO, THREE], [FIVE, ANY]);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: FIVE, attacker: ONE },
        { blocker: FIVE, attacker: TWO },
        { blocker: FIVE, attacker: THREE },
      ]).ok,
    ).toBe(true);
  });

  test('the same attacker twice by one creature is refused', () => {
    const g = twoSeats([ONE, TWO], [FIVE, BRAVE]);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: FIVE, attacker: ONE },
        { blocker: FIVE, attacker: ONE },
      ]).ok,
    ).toBe(false);
  });

  test('two creatures may both block an attacker while one of them blocks another too', () => {
    const g = twoSeats([ONE, TWO], [FIVE, GUARD_TWO, BRAVE]);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: FIVE, attacker: ONE },
        { blocker: FIVE, attacker: TWO },
        { blocker: GUARD_TWO, attacker: TWO },
      ]).ok,
    ).toBe(true);
  });

  test('the ability is only for the creatures its controller has: an opponent’s creature blocks one', () => {
    // Seat 0 controls the source; the filter says "you", so seat 1's creature is not reached.
    const b = withCards(scenario()).seat(0).battlefield(ONE).battlefield(TWO).battlefield(BRAVE);
    b.library(...FILLER)
      .seat(1)
      .battlefield(FIVE)
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: ONE, target: { player: 1 } },
      { attacker: TWO, target: { player: 1 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    expect(
      g.act(1).try.declareBlockers([
        { blocker: FIVE, attacker: ONE },
        { blocker: FIVE, attacker: TWO },
      ]).ok,
    ).toBe(false);
  });
});

describe('with several opponents', () => {
  /** Three seats: seat 0 sends ONE and TWO at seat 1 and THREE at seat 2; seat 1 has a 5/5 with the ability, seat 2 a 5/5 without. */
  function threeSeats(seat1: readonly string[], seat2: readonly string[]) {
    const b = withCards(scenario({ seats: 3 }))
      .seat(0)
      .battlefield(ONE)
      .battlefield(TWO)
      .battlefield(THREE);
    b.library(...FILLER).seat(1);
    for (const c of seat1) b.battlefield(c);
    b.library(...FILLER).seat(2);
    for (const c of seat2) b.battlefield(c);
    b.library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: ONE, target: { player: 1 } },
      { attacker: TWO, target: { player: 1 } },
      { attacker: THREE, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    return g;
  }

  test('a creature blocks two of the attackers aimed at its controller, never one aimed at another player', () => {
    const g = threeSeats([FIVE, BRAVE], [FIVE]);
    expect(g.state.pending?.seat).toBe(1);
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    expect(d.attackers).toHaveLength(2);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: FIVE, attacker: ONE },
        { blocker: FIVE, attacker: THREE },
      ]).ok,
    ).toBe(false);
    g.act(1).declareBlockers([
      { blocker: FIVE, attacker: ONE },
      { blocker: FIVE, attacker: TWO },
    ]);
    // Seat 2, whose creature has no extra block, declares next and blocks its one attacker.
    expect(g.state.pending?.seat).toBe(2);
    g.act(2).declareBlockers([{ blocker: FIVE, attacker: THREE }]);
    expect(g.state.combat?.attackers.every((a) => a.blocked)).toBe(true);
  });

  test('the defender, not the active player, divides the damage of a creature that blocks two', () => {
    const g = threeSeats([GUARD_THREE, BRAVE], []);
    g.act(1).declareBlockers([
      { blocker: GUARD_THREE, attacker: ONE },
      { blocker: GUARD_THREE, attacker: TWO },
    ]);
    g.passAll();
    // The active player has no division of their own to make: the only choice is the blocker's, and it is seat 1's.
    const d = g.state.pending;
    if (d?.kind !== 'assignDamage') throw new Error(`expected assignDamage, got ${d?.kind}`);
    expect(d.seat).toBe(1);
    expect(d.choices).toHaveLength(1);
    expect(d.choices[0]?.blockers.map((b) => b.lethal)).toEqual([1, 2]);
    // Too little, or onto something that is not blocked, is refused.
    expect(g.act(1).try.assignDamage([{ from: GUARD_THREE, to: ONE, amount: 1 }]).ok).toBe(false);
    g.act(1).assignDamage([
      { from: GUARD_THREE, to: ONE, amount: 1 },
      { from: GUARD_THREE, to: TWO, amount: 2 },
    ]);
    // Both attackers took lethal damage and the blocker took 1 + 2 = 3, so it dies as well.
    g.expect.zone(ONE, 'graveyard', { seat: 0 });
    g.expect.zone(TWO, 'graveyard', { seat: 0 });
    g.expect.zone(GUARD_THREE, 'graveyard', { seat: 1 });
  });

  test('an attacker with its own division and a blocker with its own are asked one after the other', () => {
    // Seat 1 double-blocks THREE... with two creatures aimed at seat 1; seat 2 blocks nothing. ONE is blocked by two (a division of its own, seat 0's),
    // and the 5/5 that blocks ONE and TWO divides too (seat 1's).
    const g = threeSeats([FIVE, BRAVE, GUARD_TWO], []);
    g.act(1).declareBlockers([
      { blocker: FIVE, attacker: ONE },
      { blocker: FIVE, attacker: TWO },
      { blocker: GUARD_TWO, attacker: ONE },
    ]);
    g.passAll();
    const first = g.state.pending;
    if (first?.kind !== 'assignDamage') throw new Error('expected assignDamage');
    expect(first.seat).toBe(0); // ONE is blocked twice: the active player divides it first
    expect(first.choices.map((c) => c.source)).toHaveLength(1);
    g.act(0).assignDamage([{ from: ONE, to: FIVE, amount: 1 }]);
    const second = g.state.pending;
    if (second?.kind !== 'assignDamage') throw new Error('expected a second assignDamage');
    expect(second.seat).toBe(1);
    g.act(1).assignDamage([
      { from: FIVE, to: ONE, amount: 2 },
      { from: FIVE, to: TWO, amount: 3 },
    ]);
    g.expect.pending('priority', 0);
  });
});
