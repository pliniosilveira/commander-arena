// "When this creature dies, exile it and choose target creature an opponent controls. When that creature leaves the battlefield, return this card from exile to the battlefield under its
// owner's control" (the shape of Lucius the Eternal, SYNTHETIC here): a dies trigger whose target is a creature of any opponent, an exile, and a delayed triggered ability about that target.
// Pins: CR 603.7 and 603.7c (the delayed ability is about the creature chosen, and about the card the exile moved), CR 603.6c (a leaves-the-battlefield ability looks back in time), CR 400.7
// (a card that left exile since is a new object and is not returned), CR 608.2b (a trigger whose only target is illegal does nothing, so the card is not exiled), CR 110.2 (it returns under
// its owner's control). Cards are SYNTHETIC; seats 0, 1 and 2.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LUCIUS = 'SYNTHETIC Delayed Leaves Warrior';
const SNATCH = 'SYNTHETIC Exile Snatcher';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 8 }, () => 'Swamp');

const dies: Ability = {
  kind: 'triggered',
  trigger: { kind: 'dies', what: { kind: 'this' } },
  targets: [
    {
      id: 't1',
      what: {
        kind: 'object',
        filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
      },
    },
  ],
  effect: {
    kind: 'sequence',
    effects: [
      { kind: 'exile', objects: { kind: 'triggerCard' } },
      {
        kind: 'delayedLeaves',
        objects: { kind: 'target', id: 't1' },
        effect: {
          kind: 'moveToZone',
          objects: { kind: 'moved' },
          to: 'battlefield',
          controller: 'owner',
        },
      },
    ],
  },
};

const lucius = singleFaceCard({
  name: LUCIUS,
  manaCost: ['3', 'B', 'R'],
  types: ['creature'],
  colors: ['B', 'R'],
  colorIdentity: ['B', 'R'],
  power: 5,
  toughness: 3,
  oracleText: 'SYNTHETIC test text.',
  abilities: [dies],
});

const snatch = singleFaceCard({
  name: SNATCH,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Return target card from exile to its owner’s hand.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'exile' } } }],
    effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
  },
});

/** Seat 0 owns the warrior and a Bolt; seats 1 and 2 each control a creature (seat 1: Bears, seat 2: Elves). Seat 1 holds a Bolt and a Snatcher. */
const board = () =>
  scenario({ seats: 3 })
    .define(lucius)
    .define(snatch)
    .seat(0)
    .library(...LIBRARY)
    .hand(BOLT)
    .battlefield(LUCIUS)
    .battlefield('Mountain', { count: 2 })
    .seat(1)
    .library(...LIBRARY)
    .hand(BOLT, SNATCH)
    .battlefield(BEARS)
    .battlefield('Mountain', { count: 2 })
    .battlefield('Island')
    .seat(2)
    .library(...LIBRARY)
    .battlefield(ELVES)
    .at('precombatMain', { active: 0 })
    .build();

/** The warrior dies to a Bolt of its owner and its trigger targets the creature `target` (a choice among two opponents' creatures); the trigger is on the stack. */
const diesTargeting = (target: string) => {
  const g = board();
  g.act(0).cast(BOLT, { pay: true, targets: [LUCIUS] });
  g.passAll();
  g.act(0).chooseTargets(target);
  return g;
};

describe('the card is valid', () => {
  test('validateCard finds nothing wrong', () => {
    expect(validateCard(lucius)).toEqual([]);
  });
});

describe('the dies trigger with a target among several opponents', () => {
  test('offers the creatures of both opponents, not its owner’s', () => {
    const g = board();
    g.act(0).cast(BOLT, { pay: true, targets: [LUCIUS] });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('targets');
    const legal = d?.kind === 'targets' ? (d.specs[0]?.legal ?? []) : [];
    expect(legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])).sort()).toEqual(
      [g.id(BEARS), g.id(ELVES)].sort(),
    );
  });

  test('exiles the card on resolution and waits for the creature to leave', () => {
    const g = diesTargeting(ELVES);
    g.passAll();
    g.expect.zone(LUCIUS, 'exile', { seat: 0 });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.expect.invariants();
  });

  test('returns the card under its owner’s control when the chosen creature of another opponent dies (CR 603.7)', () => {
    const g = diesTargeting(BEARS);
    g.passAll();
    g.expect.zone(LUCIUS, 'exile', { seat: 0 });
    g.pass();
    g.act(1).cast(BOLT, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(LUCIUS, 'battlefield', { seat: 0 });
    expect(g.state.delayedTriggers).toEqual([]);
    g.expect.invariants();
  });

  test('a creature of the other opponent leaving does not return it', () => {
    const g = diesTargeting(ELVES);
    g.passAll();
    g.pass();
    g.act(1).cast(BOLT, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(LUCIUS, 'exile', { seat: 0 });
    expect(g.state.delayedTriggers).toHaveLength(1);
  });

  test('leaving the battlefield by any means returns it, and only once', () => {
    const g = diesTargeting(BEARS);
    g.passAll();
    g.pass();
    g.act(1).cast(BOLT, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(LUCIUS, 'battlefield', { seat: 0 });
    expect(g.state.delayedTriggers).toEqual([]);
  });
});

describe('the card is no longer the object that was exiled (CR 400.7)', () => {
  test('a card that left exile before the creature left is not returned', () => {
    const g = diesTargeting(BEARS);
    g.passAll();
    g.pass();
    g.act(1).cast(SNATCH, { pay: true, targets: [LUCIUS] });
    g.passAll();
    g.expect.zone(LUCIUS, 'hand', { seat: 0 });
    g.pass();
    g.act(1).cast(BOLT, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(LUCIUS, 'hand', { seat: 0 });
    g.expect.noObject(LUCIUS, { zone: 'battlefield' });
  });
});

describe('the target is gone before the trigger resolves (CR 608.2b)', () => {
  test('the trigger does nothing: the card stays in the graveyard', () => {
    const g = diesTargeting(BEARS);
    // The trigger is on the stack; seat 0 passes and seat 1 kills its own creature in response.
    g.pass();
    g.act(1).cast(BOLT, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(LUCIUS, 'graveyard', { seat: 0 });
    expect(g.state.delayedTriggers).toEqual([]);
    g.expect.invariants();
  });
});
