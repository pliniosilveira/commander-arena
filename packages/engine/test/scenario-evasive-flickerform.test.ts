// "Exile enchanted creature and all Auras attached to it. At the beginning of the next end step, return that card ... If you do, return the other cards exiled this way ...
// attached to that creature." (Flickerform's wording, the engine's `flickerWithAuras`). Pins: CR 603.7c (the delayed ability is about the cards in exile), 303.4f and 303.4g (an
// Aura put onto the battlefield attached; one that cannot enchant stays), 111.8 (a token is gone). All cards are SYNTHETIC or real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability } from '../src/index';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const FORM = 'SYNTHETIC Flicker Halo';
const BIG = 'SYNTHETIC Big Halo';
const PLAIN = 'SYNTHETIC Plain Halo';
const BEARS = 'Grizzly Bears';

const halo = (name: string, filter: Record<string, unknown>, abilities: readonly Ability[] = []) =>
  singleFace({
    name,
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'SYNTHETIC',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'enchant', filter } } as unknown as Ability,
      ...abilities,
    ],
  });

const form = halo(FORM, { types: ['creature'] }, [
  {
    kind: 'activated',
    cost: [{ kind: 'mana', symbols: ['W'] }],
    effect: { kind: 'flickerWithAuras', object: { kind: 'attached' } },
  },
]);

const spawn = singleFace({
  name: 'SYNTHETIC Spawn Bear',
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'SYNTHETIC',
  spell: {
    effect: {
      kind: 'createToken',
      token: {
        kind: 'custom',
        definition: {
          name: 'Bear',
          types: ['creature'],
          subtypes: ['Bear'],
          colors: ['G'],
          supertypes: [],
          manaCost: [],
          power: 2,
          toughness: 2,
          abilities: [],
        },
      },
      count: 1,
    } as never,
  },
});

const destroy = singleFace({
  name: 'SYNTHETIC Unmake Aura',
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC',
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['enchantment'] } },
      },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  },
});

const board = () =>
  scenario({ seats: 3 })
    .define(form)
    .define(halo(BIG, { types: ['creature'], power: { cmp: 'atLeast', value: 3 } }))
    .define(halo(PLAIN, { types: ['creature'] }))
    .seat(0)
    .library('Plains', { count: 8 })
    .battlefield('Plains', { count: 4 })
    .battlefield(FORM, { attachedTo: BEARS })
    .seat(1)
    .library('Plains', { count: 8 })
    .battlefield(BEARS, { counters: { '+1/+1': 2 } })
    .battlefield(BIG, { attachedTo: BEARS })
    .seat(2)
    .library('Plains', { count: 8 })
    .battlefield(PLAIN, { attachedTo: BEARS })
    // Another creature the Auras could enchant: they return attached to "that creature", not to one their owners pick.
    .battlefield('Serra Angel')
    .at('precombatMain')
    .build();

test("the card is valid; only an ability of what is enchanted, and hostCards is the engine's", () => {
  expect(validateCard(form)).toEqual([]);
  const bad = halo(FORM, { types: ['creature'] }, [
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      effect: { kind: 'flickerWithAuras', object: { kind: 'attached' }, hostCards: [] },
    },
  ]);
  expect(validateCard(bad)).not.toEqual([]);
});

describe('flicker with Auras, 3 seats', () => {
  test('all leave at once; the creature returns, then the Auras that can still enchant it, under their owners', () => {
    const g = board();
    g.act(0).activate(FORM, { pay: true });
    g.passAll();
    for (const name of [BEARS, FORM, BIG, PLAIN]) {
      expect(g.find({ name, zone: 'exile' })).toHaveLength(1);
    }
    g.advanceTo('end');
    g.passAll();
    const [bears] = g.find({ name: BEARS, zone: 'battlefield' });
    expect(bears?.owner).toBe(1);
    expect(bears?.counters['+1/+1'] ?? 0).toBe(0);
    for (const [name, owner] of [
      [FORM, 0],
      [PLAIN, 2],
    ] as const) {
      const [aura] = g.find({ name, zone: 'battlefield' });
      expect(aura?.attachedTo).toBe(bears?.id);
      expect(aura?.owner).toBe(owner);
    }
    // The creature is 2/2 again: the Aura that needs power 3 stays where it is (CR 303.4g).
    expect(g.find({ name: BIG, zone: 'exile' })).toHaveLength(1);
    g.expect.invariants();
  });

  test('the Aura destroyed in response: the creature it enchanted is still exiled and comes back with the other Auras', () => {
    const g = scenario({ seats: 3 })
      .define(form)
      .define(destroy)
      .define(halo(PLAIN, { types: ['creature'] }))
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield('Plains', { count: 4 })
      .battlefield(FORM, { attachedTo: BEARS })
      .hand('SYNTHETIC Unmake Aura')
      .seat(1)
      .library('Plains', { count: 8 })
      .battlefield(BEARS)
      .battlefield(PLAIN, { attachedTo: BEARS })
      .seat(2)
      .library('Plains', { count: 8 })
      .at('precombatMain')
      .build();
    g.act(0).activate(FORM, { pay: true });
    g.act(0).cast('SYNTHETIC Unmake Aura', { targets: [{ name: FORM, seat: 0 }], pay: true });
    g.passAll();
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    const [bears] = g.find({ name: BEARS, zone: 'battlefield' });
    expect(g.find({ name: PLAIN, zone: 'battlefield' })[0]?.attachedTo).toBe(bears?.id);
    expect(g.find({ name: FORM, zone: 'graveyard' })).toHaveLength(1);
  });

  test('a token never comes back, so its Auras stay exiled (CR 111.8)', () => {
    const g = scenario({ seats: 3 })
      .define(form)
      .define(spawn)
      .seat(0)
      .library('Plains', { count: 8 })
      .battlefield('Forest')
      .battlefield('Plains', { count: 4 })
      .hand(FORM, 'SYNTHETIC Spawn Bear')
      .seat(1)
      .library('Plains', { count: 8 })
      .seat(2)
      .library('Plains', { count: 8 })
      .at('precombatMain')
      .build();
    g.act(0).cast('SYNTHETIC Spawn Bear', { pay: true });
    g.passAll();
    g.act(0).cast(FORM, { targets: [{ name: 'Bear', seat: 0 }], pay: true });
    g.passAll();
    g.act(0).activate(FORM, { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    expect(g.find({ name: FORM, zone: 'exile' })).toHaveLength(1);
    expect(g.find({ name: FORM, zone: 'battlefield' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('nothing returns before the end step, and the ability is used up after it', () => {
    const g = board();
    g.act(0).activate(FORM, { pay: true });
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('end');
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(0);
  });
});
