// "Target permanent you control gains protection from each of your opponents until end of turn." (Cliffside Rescuer, the Mystic Intellect deck): `grantProtectionFromPlayer` with no
// `player`, so only the permanents get it, from `eachOpponent`. The tests play three seats: both opponents are stopped, the controller is not.
// Pins: CR 702.16i ("protection from each [set of players]" is one protection from each of them), CR 702.16k (protection from a player: from each object that player controls; no
// targeting, no blocking, damage prevented), CR 702.16b, 702.16e, 702.16f, CR 611.2a (until end of turn), CR 611.2c (the permanent is the one named as it resolves).
// Rulings of the card (2019-08-23, wotc, research only): the players are fixed as the ability resolves, so if an opponent later gains control of the permanent it still has protection
// from that player; protection from a player is protection from each object that player controls.
// The cards are SYNTHETIC; defined here.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import type { ObjectId } from '../src/ids';
import { type CardDefinition, type PendingDecision, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const WARD = 'SYNTHETIC Ward Off Opponents'; // sorcery: target permanent you control gains protection from each of your opponents until end of turn
const GIFT = 'SYNTHETIC Gift Creatures'; // sorcery: target opponent gains control of each creature you control
const BEARS = 'Grizzly Bears';
const BIG = 'SYNTHETIC Vanilla 3/3';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const PROTECT: Effect = {
  kind: 'grantProtectionFromPlayer',
  objects: { kind: 'target', id: 't1' },
  from: { kind: 'eachOpponent' },
  duration: 'untilEndOfTurn',
};

const sorcery = (
  name: string,
  spell: NonNullable<CardDefinition['faces'][number]['spell']>,
): CardDefinition =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'SYNTHETIC',
    spell,
  });

const ward = sorcery(WARD, {
  targets: [
    { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', controller: 'you' } } },
  ],
  effect: PROTECT,
});
const gift = sorcery(GIFT, {
  targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
  effect: {
    kind: 'gainControl',
    objects: {
      kind: 'each',
      filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
    },
    player: { kind: 'target', id: 't1' },
    duration: 'permanent',
  },
});

/** Seat 0 has the Bears and the Ward; seats 1 and 2 each have a Bolt with a Mountain, and seat 1 a 3/3. */
const table = (): ScenarioGame =>
  scenario({ seats: 3 })
    .define(ward)
    .define(gift)
    .seat(0)
    .hand(WARD, GIFT, BOLT)
    .library(...LIBRARY)
    .battlefield('Mountain', 'Island', 'Island', BEARS)
    .seat(1)
    .library(...LIBRARY)
    .hand(BOLT)
    .battlefield('Mountain', BIG)
    .seat(2)
    .library(...LIBRARY)
    .hand(BOLT)
    .battlefield('Mountain')
    .at('precombatMain', { active: 0 })
    .build();

const warded = (): ScenarioGame => {
  const g = table();
  g.act(0).cast(WARD, { targets: [BEARS], pay: true });
  g.passAll();
  return g;
};

/** What the seat's Bolt may target (the cast is cancelled). */
function boltTargets(g: ScenarioGame, seat: 0 | 1 | 2): { players: number[]; objects: ObjectId[] } {
  g.act(seat).cast(BOLT);
  const d: PendingDecision | null = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  const legal = d.specs[0]?.legal ?? [];
  g.act(seat).cancel();
  return {
    players: legal.flatMap((t) => (t.kind === 'player' ? [t.seat] : [])),
    objects: legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])),
  };
}

describe('the node', () => {
  test('is valid with permanents and no player', () => {
    expect(validateCard(ward)).toEqual([]);
    expect(validateCard(gift)).toEqual([]);
  });

  test('is refused with neither players nor permanents', () => {
    const { objects: _objects, ...bare } = PROTECT as Extract<
      Effect,
      { kind: 'grantProtectionFromPlayer' }
    >;
    const card = sorcery('SYNTHETIC Nobody Protected', { effect: bare });
    expect(validateCard(card).length).toBeGreaterThan(0);
  });
});

describe('three seats', () => {
  test('neither opponent can target the permanent; the controller still can, and the players are not protected', () => {
    const g = warded();
    const bears = g.id(BEARS);
    g.act(0).pass();
    for (const seat of [1, 2] as const) {
      expect(g.state.turn.prioritySeat).toBe(seat);
      const found = boltTargets(g, seat);
      expect(found.objects, `seat ${seat}`).not.toContain(bears);
      expect(found.players, `seat ${seat}`).toContain(0);
      if (seat === 1) g.act(seat).pass();
    }
  });

  test('the controller may still target it', () => {
    const g = warded();
    expect(boltTargets(g, 0).objects).toContain(g.id(BEARS));
  });

  test('an opponent creature cannot block it: with no legal block the defender is not even asked', () => {
    const attack = (g: ScenarioGame) => {
      g.advanceTo('declareAttackers');
      g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
      g.passAll();
    };
    const plain = table();
    attack(plain);
    plain.expect.pending('declareBlockers', 1);
    const g = warded();
    attack(g);
    g.expect.step('declareBlockers');
    g.expect.pending('priority', 0);
    const life = g.state.seats[1]?.life ?? 0;
    g.advanceTo('combatDamage');
    g.expect.life(1, life - 2);
  });

  test('it ends with the turn: on the next turn the opponent may target it again', () => {
    const g = warded();
    const bears = g.id(BEARS);
    g.advanceTo('upkeep', { turn: g.state.turn.number + 1 });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(boltTargets(g, 1).objects).toContain(bears);
  });

  test('ruling: the opponents are fixed as it resolves, so a new controller among them is still stopped and the old controller is not', () => {
    const g = warded();
    g.act(0).cast(GIFT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    const bears = g.id(BEARS);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.act(0).pass();
    expect(g.state.turn.prioritySeat).toBe(1);
    expect(boltTargets(g, 1).objects, 'the new controller').not.toContain(bears);
    g.act(1).pass();
    expect(boltTargets(g, 2).objects, 'the other opponent').not.toContain(bears);
    g.act(2).pass();
    expect(g.state.turn.prioritySeat).toBe(0);
    expect(boltTargets(g, 0).objects, 'the old controller').toContain(bears);
  });
});
