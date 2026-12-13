// "Whenever ~ and at least three other creatures attack, you choose which creatures block this combat and how those creatures block." (Odric, Master Tactician): the battalion trigger
// (`attackBatch`, `includesSource`, `atLeast` 4) and `controlBlocks` with `duration` `combat`, which makes the controller answer the declare blockers decision of each defender
// for this combat only. Pins: CR 508.1 and 603.2c (the batch trigger), CR 509.1a (who declares), CR 509.1b (restrictions still bind), CR 500.8 (an additional combat is a new combat).
// The card is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { getLegalActions } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const ODRIC = 'SYNTHETIC Odric';
const BEAR = 'Grizzly Bears';
const FLIER = 'SYNTHETIC Flier 1/1';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const odric = singleFaceCard({
  name: ODRIC,
  manaCost: ['2', 'W', 'W'],
  types: ['creature'],
  subtypes: ['Human', 'Soldier'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 3,
  toughness: 4,
  oracleText:
    'First strike\nWhenever Odric and at least three other creatures attack, you choose which creatures block this combat and how those creatures block.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attackBatch', who: 'you', atLeast: 4, includesSource: true },
      effect: { kind: 'controlBlocks', duration: 'combat' },
    },
  ],
});

/** Seat 0 has Odric and `others` Bears; every other seat has two Bears. */
const table = (seats: 2 | 3 | 4, others: number): ScenarioGame => {
  let b = scenario({ seats })
    .define(odric)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(ODRIC, ...Array.from({ length: others }, () => BEAR));
  for (let s = 1; s < seats; s += 1) {
    b = b
      .seat(s as 1 | 2 | 3)
      .library(...LIBRARY)
      .battlefield(BEAR, BEAR);
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

const attackWith = (g: ScenarioGame, others: number, target?: { player: number }) => {
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([
    { attacker: ODRIC, ...(target ? { target } : {}) },
    ...Array.from({ length: others }, (_, nth) => ({
      attacker: { name: BEAR, seat: 0, nth },
      ...(target ? { target } : {}),
    })),
  ] as never);
};

const pending = (g: ScenarioGame) => {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') throw new Error(`pending is ${d?.kind}`);
  return d;
};

describe('the trigger', () => {
  test('Odric and three other attackers: the controller, not the defender, is asked for the blocks', () => {
    const g = table(2, 3);
    attackWith(g, 3);
    g.passAll(); // the trigger resolves
    expect(g.state.combat?.blocksChosenBy).toBe(0);
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = pending(g);
    expect([d.seat, d.defender]).toEqual([0, 1]);
    expect(d.candidates).toHaveLength(2);
    // the defender cannot answer
    expect(getLegalActions(g.state, 1)).toEqual([]);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'declareBlockers')).toBe(true);
  });

  test('with only two other attackers it does not trigger and the defender blocks', () => {
    const g = table(2, 2);
    attackWith(g, 2);
    g.passAll();
    expect(g.state.combat?.blocksChosenBy).toBeUndefined();
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = pending(g);
    expect([d.seat, d.defender]).toEqual([1, undefined]);
  });

  test('Odric must be one of the attackers', () => {
    const g = table(2, 4);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers(
      [0, 1, 2, 3].map((nth) => ({ attacker: { name: BEAR, seat: 0, nth } })) as never,
    );
    g.passAll();
    expect(g.state.combat?.blocksChosenBy).toBeUndefined();
  });
});

describe('the declaration', () => {
  test('blocks chosen by the controller are the defender creatures and take effect', () => {
    const g = table(2, 3);
    attackWith(g, 3);
    g.passAll();
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = pending(g);
    const blocker = d.candidates[0]?.blocker as never;
    const attacker = d.attackers[0]?.attacker as never;
    g.choose(0, { kind: 'declareBlockers', blocks: [{ blocker, attacker }] });
    expect(g.state.combat?.blocks).toEqual([{ blocker, attacker }]);
    g.expect.invariants();
  });

  test('an illegal assignment is refused: a ground creature cannot block a flier', () => {
    const h = scenario({ seats: 2 })
      .define(odric)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ODRIC, BEAR, BEAR, FLIER)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEAR, BEAR)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    h.advanceTo('declareAttackers');
    h.act(0).declareAttackers([
      { attacker: ODRIC },
      { attacker: { name: BEAR, seat: 0, nth: 0 } },
      { attacker: { name: BEAR, seat: 0, nth: 1 } },
      { attacker: FLIER },
    ] as never);
    h.passAll();
    h.advanceTo('declareBlockers');
    h.passAll();
    const d = pending(h);
    const flier = d.attackers.find(
      (a) => !d.candidates.every((c) => c.canBlock.includes(a.attacker)),
    );
    expect(flier).toBeDefined();
    const blocker = d.candidates[0]?.blocker as never;
    const result = h.act(0).try.action({
      kind: 'declareBlockers',
      blocks: [{ blocker, attacker: flier?.attacker as never }],
    });
    expect(result.ok).toBe(false);
    expect(h.state.pending?.kind).toBe('declareBlockers');
  });

  test('the effect ends with the combat', () => {
    const g = table(2, 3);
    attackWith(g, 3);
    g.passAll();
    expect(g.state.combat?.blocksChosenBy).toBe(0);
    g.advanceTo('declareBlockers');
    g.passAll();
    g.choose(0, { kind: 'declareBlockers', blocks: [] });
    g.advanceTo('postcombatMain');
    expect(g.state.combat).toBeNull();
    expect(g.state.turnLog.blocksChosenBy).toBeUndefined();
  });
});

describe('several defenders', () => {
  test('with three seats attacked, the controller declares the blocks of each defender in turn', () => {
    const g = table(3, 3);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: ODRIC, target: { player: 1 } },
      { attacker: { name: BEAR, seat: 0, nth: 0 }, target: { player: 1 } },
      { attacker: { name: BEAR, seat: 0, nth: 1 }, target: { player: 2 } },
      { attacker: { name: BEAR, seat: 0, nth: 2 }, target: { player: 2 } },
    ] as never);
    g.passAll();
    g.advanceTo('declareBlockers');
    g.passAll();
    const first = pending(g);
    expect([first.seat, first.defender]).toEqual([0, 1]);
    const b1 = first.candidates[0]?.blocker as never;
    g.choose(0, {
      kind: 'declareBlockers',
      blocks: [{ blocker: b1, attacker: first.attackers[0]?.attacker as never }],
    });
    const second = pending(g);
    expect([second.seat, second.defender]).toEqual([0, 2]);
    // a creature of the first defender is not one of the candidates for the second
    expect(second.candidates.some((c) => c.blocker === b1)).toBe(false);
    const b2 = second.candidates[0]?.blocker as never;
    g.choose(0, {
      kind: 'declareBlockers',
      blocks: [{ blocker: b2, attacker: second.attackers[0]?.attacker as never }],
    });
    expect(g.state.combat?.blocks).toHaveLength(2);
    g.expect.invariants();
  });

  test('a player who is not attacked does not get to block', () => {
    const g = table(4, 3);
    attackWith(g, 3, { player: 1 });
    g.passAll();
    g.advanceTo('declareBlockers');
    g.passAll();
    const d = pending(g);
    expect(d.defender).toBe(1);
    g.choose(0, { kind: 'declareBlockers', blocks: [] });
    expect(g.state.pending?.kind).not.toBe('declareBlockers');
  });
});
