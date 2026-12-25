// CR 723.1, 723.3 to 723.6 (Controlling Another Player) and 800.4a: `controlNextTurn` with SYNTHETIC cards. The engine asks the controller every decision of the controlled
// player during that player's next turn, and takes the answer as theirs.
import { describe, expect, test } from 'vitest';
import { determinize } from '../src/determinize';
import { validateCard } from '../src/index';
import { createRng } from '../src/rng';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { getView, singleFaceCard } from './dsl-helpers';

const slot = (id: string) => ({ kind: 'target' as const, id });

/** SYNTHETIC: "Choose target player and another target player. The first controls the second's next turn, and the second the first's." */
const SWAP = singleFaceCard({
  name: 'SYNTHETIC Mutual Puppetry',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC mutual control.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'player', filter: 'any' } },
      { id: 't2', what: { kind: 'player', filter: 'any' }, differentFrom: 't1' },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'controlNextTurn', player: slot('t2'), by: slot('t1') },
        { kind: 'controlNextTurn', player: slot('t1'), by: slot('t2') },
      ],
    },
  },
});
/** SYNTHETIC: "You control target player during that player's next turn." */
const PUPPET = singleFaceCard({
  name: 'SYNTHETIC Puppet String',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC control.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
    effect: { kind: 'controlNextTurn', player: slot('t1') },
  },
});
/** SYNTHETIC: "Target player skips their next turn." */
const STALL = singleFaceCard({
  name: 'SYNTHETIC Stall',
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC skip.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
    effect: { kind: 'skipTurns', player: slot('t1') },
  },
});
const CARDS = [SWAP, PUPPET, STALL];

function table(seats: 2 | 3, hand0: readonly string[] = [SWAP.name]): ScenarioGame {
  let b = scenario({ seats });
  for (const card of CARDS) b = b.define(card);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat)
      .life(20)
      .hand(...(seat === 0 ? hand0 : ['Lightning Bolt']))
      .battlefield(...(seat === 0 ? ['Swamp', 'Swamp'] : ['Mountain', 'Grizzly Bears']))
      .library(...Array.from({ length: 12 }, () => 'Island'));
  }
  return b.at('precombatMain', { active: 0 }).build();
}

const cast = (g: ScenarioGame, name: string, ...players: number[]) => {
  g.act(0).cast(name, { pay: true, targets: players.map((player) => ({ player })) });
  g.passAll();
};
/** Passes and declares nothing until the turn of `seat` begins and its first decision is pending. */
const toTurnOf = (g: ScenarioGame, seat: number) => {
  for (let i = 0; i < 200; i += 1) {
    const d = g.state.pending;
    if (g.state.turn.activeSeat === seat && g.state.turn.step === 'precombatMain') return;
    if (d === null) break;
    if (d.kind === 'priority') g.choose(d.seat, { kind: 'pass' });
    else if (d.kind === 'declareAttackers')
      g.choose(d.seat, { kind: 'declareAttackers', attacks: [] });
    else if (d.kind === 'declareBlockers')
      g.choose(d.seat, { kind: 'declareBlockers', blocks: [] });
    else throw new Error(`unexpected ${d.kind}`);
  }
  throw new Error(`did not reach the turn of seat ${seat}`);
};

describe('control of a player during their next turn (CR 723.1)', () => {
  test('the SYNTHETIC cards are valid', () => {
    for (const card of CARDS) expect(validateCard(card)).toEqual([]);
  });

  test('the controller is asked the decisions of the controlled turn and pays with their resources', () => {
    const g = table(2);
    cast(g, SWAP.name, 0, 1);
    toTurnOf(g, 1);
    expect(g.state.turn.controlledBy).toBe(0);
    const d = g.state.pending;
    expect(d?.seat).toBe(0);
    expect(d?.onBehalfOf).toBe(1);
    expect(d?.control).toBe('turn');
    // The controlled player can't act.
    expect(g.act(1).try.pass().ok).toBe(false);
    // CR 723.5a: seat 0 casts seat 1's Bolt with seat 1's Mountain, at seat 1.
    g.act(0).cast({ name: 'Lightning Bolt', seat: 1 }, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 17);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('both players control each other, one turn each, and then the game is normal again', () => {
    const g = table(2);
    cast(g, SWAP.name, 0, 1);
    toTurnOf(g, 1);
    expect(g.state.turn.controlledBy).toBe(0);
    g.choose(0, { kind: 'pass' });
    toTurnOf(g, 0);
    expect(g.state.turn.controlledBy).toBe(1);
    expect(g.state.pending?.seat).toBe(1);
    expect(g.state.pending?.onBehalfOf).toBe(0);
    g.choose(1, { kind: 'pass' });
    toTurnOf(g, 1);
    expect(g.state.turn.controlledBy).toBeUndefined();
    expect(g.state.pending?.seat).toBe(1);
  });

  test('three seats: the two targets control each other and the caster is left alone', () => {
    const g = table(3);
    cast(g, SWAP.name, 1, 2);
    toTurnOf(g, 1);
    expect(g.state.turn.controlledBy).toBe(2);
    g.choose(2, { kind: 'pass' });
    toTurnOf(g, 2);
    expect(g.state.turn.controlledBy).toBe(1);
    g.choose(1, { kind: 'pass' });
    toTurnOf(g, 0);
    expect(g.state.turn.controlledBy).toBeUndefined();
    expect(g.state.pending?.seat).toBe(0);
  });

  test('a single target is not two different players', () => {
    const g = table(2);
    const r = g
      .act(0)
      .try.action({ kind: 'castSpell', object: g.find({ name: SWAP.name })[0]?.id as never });
    expect(r.ok).toBe(true);
    expect(g.state.pending?.kind).toBe('targets');
    expect(
      g.act(0).try.action({
        kind: 'chooseTargets',
        targets: [
          { kind: 'player', seat: 1, specId: 't1' },
          { kind: 'player', seat: 1, specId: 't2' },
        ],
      }).ok,
    ).toBe(false);
    expect(
      g.act(0).try.action({
        kind: 'chooseTargets',
        targets: [
          { kind: 'player', seat: 1, specId: 't1' },
          { kind: 'player', seat: 0, specId: 't2' },
        ],
      }).ok,
    ).toBe(true);
  });

  test('the last control effect on a player wins (CR 723.1a)', () => {
    const g = table(3, [PUPPET.name, SWAP.name]);
    cast(g, PUPPET.name, 2);
    cast(g, SWAP.name, 1, 2);
    expect(g.state.turnControls).toContainEqual({ seat: 2, by: 1 });
    expect(g.state.turnControls).toHaveLength(2);
  });

  test('a skipped turn leaves the control waiting for the next turn taken (CR 723.1b)', () => {
    const g = table(2, [PUPPET.name, STALL.name]);
    cast(g, PUPPET.name, 1);
    cast(g, STALL.name, 1);
    toTurnOf(g, 0);
    toTurnOf(g, 1);
    expect(g.state.turn.number).toBeGreaterThan(2);
    expect(g.state.turn.controlledBy).toBe(0);
    expect(g.state.pending?.seat).toBe(0);
  });

  test('a controller who has left the game controls nobody (CR 800.4a)', () => {
    const g = table(3);
    cast(g, SWAP.name, 1, 2);
    g.act(0).pass();
    g.choose(1, { kind: 'concede' });
    toTurnOf(g, 2);
    expect(g.state.turn.controlledBy).toBeUndefined();
    expect(g.state.pending?.seat).toBe(2);
  });

  test('the controller leaving while asked for the controlled player hands the question back', () => {
    const g = table(3);
    cast(g, SWAP.name, 1, 2);
    toTurnOf(g, 1);
    expect(g.state.pending?.seat).toBe(2);
    g.choose(2, { kind: 'concede' });
    expect(g.state.seats[2]?.hasLost).toBe(true);
    expect(g.state.pending?.seat).toBe(1);
    expect(g.state.pending?.onBehalfOf).toBeUndefined();
    g.expect.invariants();
    g.choose(1, { kind: 'pass' });
  });

  test('the controlled player may concede while the controller is asked (CR 723.6)', () => {
    const g = table(3);
    cast(g, SWAP.name, 1, 2);
    toTurnOf(g, 1);
    g.choose(1, { kind: 'concede' });
    expect(g.state.seats[1]?.hasLost).toBe(true);
    expect(g.state.seats[2]?.hasLost).toBe(false);
    expect(g.state.pending?.seat).not.toBe(1);
    g.expect.invariants();
  });

  test('the controller sees the hand of the controlled player, and others do not (CR 723.4)', () => {
    const g = table(3);
    cast(g, SWAP.name, 1, 2);
    expect(getView(g.state, 2).seats[1]?.hand).toBeNull();
    toTurnOf(g, 1);
    const view = getView(g.state, 2);
    expect(view.turnControlledBy).toBe(2);
    expect(view.seats[1]?.hand?.map((c) => c.name)).toContain('Lightning Bolt');
    expect(view.pending?.onBehalfOf).toBe(1);
    expect(getView(g.state, 0).seats[1]?.hand).toBeNull();
    expect(getView(g.state, 1).pending).toBeNull();
    // What the controller knows is kept by a sample of the game.
    const sample = determinize(g.state, 2, createRng(7));
    expect(getView(sample, 2).seats[1]?.hand).toEqual(view.seats[1]?.hand);
  });
});
