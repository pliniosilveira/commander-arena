// "Target permanent you control gains protection from each of your opponents until end of turn." (Cliffside Rescuer, Primal Genesis deck, issue 205, group 3): `grantProtectionFromPlayer`
// with no `player`, only `objects`: the permanent the target names has protection from each opponent of the controller that is in the game as the effect resolves (one protection per
// seat), and no player gains anything. The tests play three seats: both opponents are stopped.
// Pins: CR 702.16k (protection from a player: from each object that player controls), CR 702.16b (can't be targeted), CR 702.16e (can't be blocked by creatures they control, damage
// from them is prevented), CR 611.2a and 611.2c (the effect lasts until end of turn and the players are the ones there as it resolves), CR 514.2 (it ends in the cleanup step), CR 800.4a
// (a player who left the game is nobody). Ruling of the card (2019-08-23, wotc, from the deck issue's rulings comment): if an opponent somehow gains control of the permanent later in
// the turn, it still has protection from your opponents, including its new controller.
// The cards are SYNTHETIC; defined here.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import type { ObjectId } from '../src/ids';
import { type PendingDecision, validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SHELTER = 'SYNTHETIC Shelter Spell'; // target permanent you control gains protection from each of your opponents until end of turn
const GIFT = 'SYNTHETIC Poisoned Gift'; // the same, then target opponent gains control of that permanent
const BAD = 'SYNTHETIC Bad Shelter';
const BIG = 'SYNTHETIC Vanilla 3/3';
const SMALL = 'SYNTHETIC Vanilla 2/2';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const FLARE = 'SYNTHETIC Flare'; // instant: 2 damage to each creature
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const PROTECT: Effect = {
  kind: 'grantProtectionFromPlayer',
  objects: { kind: 'target', id: 't1' },
  from: { kind: 'eachOpponent' },
  duration: 'untilEndOfTurn',
};

const permanentTarget = {
  id: 't1',
  what: { kind: 'object', filter: { zone: 'battlefield', controller: 'you' } },
};

const shelter = singleFaceCard({
  name: SHELTER,
  manaCost: ['1'],
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  spell: {
    targets: [permanentTarget as never],
    effect: PROTECT,
  },
});
const gift = singleFaceCard({
  name: GIFT,
  manaCost: ['1'],
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  spell: {
    targets: [permanentTarget as never, { id: 't2', what: { kind: 'player', filter: 'opponent' } }],
    effect: {
      kind: 'sequence',
      effects: [
        PROTECT,
        {
          kind: 'gainControl',
          objects: { kind: 'target', id: 't1' },
          player: { kind: 'target', id: 't2' },
          duration: 'untilEndOfTurn',
        },
      ],
    },
  },
});

const flare = singleFaceCard({
  name: FLARE,
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC',
  spell: {
    effect: {
      kind: 'dealDamage',
      amount: 2,
      to: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
    },
  },
});

/** Seat 0 holds both spells with the creature, the walker and a small creature; seats 1 and 2 each hold a creature and a Bolt with a Mountain. */
const table = () =>
  scenario({ seats: 3 })
    .define(shelter)
    .define(gift)
    .define(flare)
    .seat(0)
    .hand(SHELTER, GIFT)
    .library(...LIBRARY)
    .battlefield('Island', 'Island', 'Island', BIG, SMALL, WALKER)
    .seat(1)
    .library(...LIBRARY)
    .hand(BOLT)
    .battlefield('Mountain', BIG)
    .seat(2)
    .library(...LIBRARY)
    .hand(BOLT, FLARE)
    .battlefield('Mountain', 'Mountain', SMALL);

const mine = { name: BIG, seat: 0 } as const;

/** What the seat's Bolt may target (the cast is cancelled): the players and the objects. */
function boltTargets(g: ScenarioGame, seat: 1 | 2): { players: number[]; objects: ObjectId[] } {
  g.act(seat).cast(BOLT);
  const d: PendingDecision | null = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  const legal = d.specs[0]?.legal ?? [];
  const found = {
    players: legal.flatMap((t) => (t.kind === 'player' ? [t.seat] : [])),
    objects: legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])),
  };
  g.act(seat).cancel();
  return found;
}

/** Seat 0 casts the Shelter on its 3/3 in its main phase and passes priority on to the opponents with it on the battlefield. */
function sheltered(): ScenarioGame {
  const g = table().at('precombatMain', { active: 0 }).build();
  g.act(0).cast(SHELTER, { targets: [mine], pay: true });
  g.passAll();
  g.act(0).pass();
  return g;
}

describe('the node is valid', () => {
  test('validateCard accepts objects with no player, and refuses neither of them', () => {
    expect(validateCard(shelter)).toEqual([]);
    expect(validateCard(gift)).toEqual([]);
    const { objects: _objects, ...bare } = PROTECT as Extract<
      Effect,
      { kind: 'grantProtectionFromPlayer' }
    >;
    const bad = singleFaceCard({
      name: BAD,
      manaCost: ['1'],
      types: ['instant'],
      colors: [],
      colorIdentity: [],
      oracleText: 'SYNTHETIC',
      spell: { effect: bare as Effect },
    });
    expect(validateCard(bad).map((i) => i.message)).toContain(
      'this protection names the players or the permanents that get it',
    );
  });
});

describe('protection from each opponent for one permanent (CR 702.16k, 702.16b, 102.2)', () => {
  test('neither opponent can target it; the other permanents and I stay targetable', () => {
    const g = sheltered();
    const protectedId = g.id(mine);
    const one = boltTargets(g, 1);
    expect(one.objects).not.toContain(protectedId);
    expect(one.objects).toContain(g.id({ name: SMALL, seat: 0 }));
    expect(one.players).toContain(0);
    g.act(1).pass();
    const two = boltTargets(g, 2);
    expect(two.objects).not.toContain(protectedId);
    expect(two.objects).toContain(g.id(WALKER));
    expect(two.players).toContain(0);
    g.expect.invariants();
  });

  test('no player gains protection: I can still be targeted by both opponents', () => {
    const g = sheltered();
    expect(boltTargets(g, 1).players).toContain(0);
    g.act(1).pass();
    expect(boltTargets(g, 2).players).toContain(0);
  });

  test('neither opponent has a creature that can block it, and it attacks past both', () => {
    const g = table().at('precombatMain', { active: 0 }).build();
    g.act(0).cast(SHELTER, { targets: [mine], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: mine, target: { player: 1 } },
      { attacker: { name: SMALL, seat: 0 }, target: { player: 2 } },
    ]);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error(`expected blockers, got ${d?.kind}`);
    const attackerOf = (name: string) => g.id({ name, seat: 0 });
    const canBlock = (seat: 1 | 2, attacker: ObjectId): boolean => {
      const blocker = g.id({ name: seat === 1 ? BIG : SMALL, seat });
      return d.candidates.find((c) => c.blocker === blocker)?.canBlock.includes(attacker) ?? false;
    };
    expect(canBlock(1, attackerOf(BIG))).toBe(false);
    expect(canBlock(2, attackerOf(SMALL))).toBe(true);
  });

  test('damage from a spell of either opponent to it is prevented, while the unprotected creatures take it (CR 702.16e)', () => {
    const g = sheltered();
    g.act(1).pass();
    g.act(2).cast(FLARE, { pay: true });
    g.passAll();
    g.expect.damage(mine, 0);
    g.expect.zone(SMALL, 'graveyard', { seat: 0 });
    g.expect.zone(SMALL, 'graveyard', { seat: 2 });
    g.expect.zone(BIG, 'battlefield', { seat: 1 });
    g.expect.damage({ name: BIG, seat: 1 }, 2);
    g.expect.invariants();
  });
});

describe('"until end of turn" and the permanents fixed on resolution (CR 611.2a, 611.2c, 514.2)', () => {
  test('it ends in the cleanup step of the turn', () => {
    const g = sheltered();
    expect(boltTargets(g, 1).objects).not.toContain(g.id(mine));
    g.act(1).pass();
    g.act(2).pass();
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 1 });
    expect(boltTargets(g, 1).objects).toContain(g.id(mine));
  });

  test('an opponent that gains control of it later in the turn is still stopped: it keeps the protection from each opponent, the new controller included (ruling)', () => {
    const g = table().at('precombatMain', { active: 0 }).build();
    const id = g.id(mine);
    g.act(0).cast(GIFT, { targets: [mine, { player: 1 }], pay: true });
    g.passAll();
    expect(controllerOf(g.state, g.object(id))).toBe(1);
    g.act(0).pass();
    expect(boltTargets(g, 1).objects).not.toContain(id);
    g.act(1).pass();
    expect(boltTargets(g, 2).objects).not.toContain(id);
  });
});
