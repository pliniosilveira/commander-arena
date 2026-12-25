// A prevention that takes a counter off the permanent, when several sources would damage it at the same time (CR 510.2, 615.1, 615.5): "If damage would be dealt to
// ~, prevent that damage. Remove a +1/+1 counter from ~." (Phantom creatures) and shield counters (CR 122.1c): all the damage is prevented and one counter goes.
// Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, Effect } from '../src/index';
import { scenario } from '../src/testing/index';

const PHANTOM = 'SYNTHETIC Phantom';
const PLAIN = 'SYNTHETIC Plain Ox'; // no abilities: only its shield counters protect it
const VOLLEY = 'SYNTHETIC Volley'; // each creature you control deals 1 damage to target creature
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const phantom = singleFace({
  name: PHANTOM,
  manaCost: ['3', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 1,
  toughness: 1,
  oracleText: 'test',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'preventDamageToThis',
        subject: { kind: 'this' },
        scope: 'all',
        removeCounter: '+1/+1',
      },
    } as Ability,
  ],
});

const plain = singleFace({
  name: PLAIN,
  manaCost: ['3', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 5,
  toughness: 5,
  oracleText: '',
});

const volley = singleFace({
  name: VOLLEY,
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'test',
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: {
      kind: 'dealDamageFromEach',
      sources: { kind: 'each', filter: { types: ['creature'], controller: 'you' } },
      to: { kind: 'target', id: 't1' },
      amount: 1,
    } as Effect,
  },
});

const noPrevent = singleFace({
  name: 'SYNTHETIC No Prevention',
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: "Damage can't be prevented.",
  abilities: [{ kind: 'static', static: { kind: 'damageCantBePrevented' } }],
});

const lock = singleFace({
  name: 'SYNTHETIC Lock',
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: "+1/+1 counters can't be removed from creatures.",
  abilities: [
    {
      kind: 'static',
      static: { kind: 'cantRemoveCounters', counter: '+1/+1', permanents: { types: ['creature'] } },
    },
  ],
});

/** Three seats: seat 0 has the Phantom, burn and `extra`; seat 1 has two Bears to block with. */
function table(
  counters: Record<string, number>,
  extra: readonly string[] = [],
  creature = PHANTOM,
) {
  return scenario({ seats: 3 })
    .define(phantom)
    .define(volley)
    .define(plain)
    .define(noPrevent)
    .define(lock)
    .seat(0)
    .library(...LIBRARY)
    .hand(VOLLEY, BOLT)
    .battlefield('Mountain', 'Mountain', ...extra)
    .battlefield(creature, { counters })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, BEARS)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

type Game = ReturnType<typeof table>;

/** `creature` attacks seat 1 and both Bears block it. */
function doubleBlocked(g: Game, creature = PHANTOM): void {
  g.advanceTo('declareAttackers');
  g.act(0).attack(creature, { player: 1 });
  g.advanceTo('declareBlockers', { block: false });
  g.act(1).declareBlockers([
    { blocker: `${BEARS}[0]`, attacker: creature },
    { blocker: `${BEARS}[1]`, attacker: creature },
  ]);
  g.advanceTo('combatDamage');
  g.act(0).defaultDamage();
}

const counter = (g: Game, kind = '+1/+1') => g.object(PHANTOM).counters[kind] ?? 0;

describe('damage from several sources at once removes one counter', () => {
  test('two blockers', () => {
    const g = table({ '+1/+1': 4 });
    doubleBlocked(g);
    g.expect.damage(PHANTOM, 0);
    expect(counter(g)).toBe(3);
    g.expect.invariants();
  });

  test('two sources of one instruction', () => {
    const g = table({ '+1/+1': 4 }, ['Grizzly Bears', 'Grizzly Bears']);
    g.act(0).cast(VOLLEY, { targets: [PHANTOM], pay: true });
    g.passAll();
    g.expect.damage(PHANTOM, 0);
    expect(counter(g)).toBe(3);
  });

  test('two separate damage events remove two', () => {
    const g = table({ '+1/+1': 4 });
    g.act(0).cast(BOLT, { targets: [PHANTOM], pay: true });
    g.passAll();
    expect(counter(g)).toBe(3);
  });

  test('with no counter left the damage is still prevented', () => {
    const g = table({});
    g.act(0).cast(BOLT, { targets: [PHANTOM], pay: true });
    g.passAll();
    g.expect.zone(PHANTOM, 'battlefield', { seat: 0 });
    g.expect.damage(PHANTOM, 0);
  });

  test('unpreventable damage is dealt and one counter is removed (CR 615.12)', () => {
    const g = table({ '+1/+1': 9 }, ['SYNTHETIC No Prevention']);
    doubleBlocked(g);
    g.expect.damage(PHANTOM, 4);
    expect(counter(g)).toBe(8);
  });

  test('a counter that cannot be removed stays, and the damage is prevented', () => {
    const g = table({ '+1/+1': 2 }, ['SYNTHETIC Lock']);
    doubleBlocked(g);
    g.expect.damage(PHANTOM, 0);
    expect(counter(g)).toBe(2);
  });

  test('one shield counter prevents all the simultaneous damage (CR 122.1c)', () => {
    const g = table({ shield: 1 }, [], PLAIN);
    doubleBlocked(g, PLAIN);
    g.expect.damage(PLAIN, 0);
    expect(g.object(PLAIN).counters.shield ?? 0).toBe(0);
  });

  test('of two shield counters one goes', () => {
    const g = table({ shield: 2 }, [], PLAIN);
    doubleBlocked(g, PLAIN);
    g.expect.damage(PLAIN, 0);
    expect(g.object(PLAIN).counters.shield).toBe(1);
  });
});
