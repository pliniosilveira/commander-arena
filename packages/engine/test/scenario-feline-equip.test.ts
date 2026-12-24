// Feline Ferocity deck (issue 216): "You may activate equip abilities any time you could cast an instant." (CR 702.6a, 602.5d, 307.5) and "Attach all Equipment you control to ~."
// (CR 701.3a, 701.3b), with "double strike as long as two or more Equipment are attached to it". Cards: the SYNTHETIC cards of this file, the real Grizzly Bears and Plains.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/index';
import { getLegalActions, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SHIKARI = 'SYNTHETIC Quick Armorer';
const KNIGHT = 'SYNTHETIC Wandering Knight';
const SWORD = 'SYNTHETIC Plain Sword';
const AXE = 'SYNTHETIC Plain Axe';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

const creature = (name: string, abilities: Ability[]) =>
  singleFaceCard({
    name,
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Cat'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC',
    abilities,
  });

const shikari = creature(SHIKARI, [{ kind: 'static', static: { kind: 'instantSpeedEquip' } }]);

const knight = creature(KNIGHT, [
  {
    kind: 'static',
    static: {
      kind: 'grantKeyword',
      subject: { kind: 'this' },
      keyword: { kind: 'doubleStrike' },
    },
    condition: {
      kind: 'amountIs',
      amount: {
        kind: 'countOf',
        filter: { subtypes: ['Equipment'], attachedTo: { kind: 'source' } },
      },
      compare: { cmp: 'atLeast', value: 2 },
    },
  },
  {
    kind: 'activated',
    cost: [{ kind: 'mana', symbols: ['0'] }],
    effect: {
      kind: 'attach',
      object: { kind: 'each', filter: { subtypes: ['Equipment'], controller: 'you' } },
      to: { kind: 'this' },
    },
  },
]);

const equipment = (name: string) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['artifact'],
    subtypes: ['Equipment'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Equip {0}',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['0'] }] } },
    ],
  });
const sword = equipment(SWORD);
const axe = equipment(AXE);

const activations = (g: { state: Parameters<typeof getLegalActions>[0] }, seat: 0 | 1 | 2) =>
  getLegalActions(g.state, seat).filter((a) => a.kind === 'activate');

describe('equip abilities at instant speed (CR 702.6a, 602.5d)', () => {
  const at = (
    step: 'beginningOfCombat' | 'declareBlockers',
    mine: string[],
    theirs: string[] = [],
  ) =>
    scenario({ seats: 3 })
      .define(shikari)
      .define(sword)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(...mine)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...theirs)
      .seat(2)
      .library(...LIBRARY)
      .at(step, { active: 0, turn: 1 })
      .build();

  test('the cards validate', () => {
    expect(validateCard(shikari)).toEqual([]);
    expect(validateCard(knight)).toEqual([]);
  });

  test('without it, an equip ability is sorcery speed', () => {
    const g = at('beginningOfCombat', [BEARS, SWORD, 'Plains']);
    expect(activations(g, 0)).toEqual([]);
  });

  test('with it, it is activated in combat and attaches', () => {
    const g = at('beginningOfCombat', [SHIKARI, BEARS, SWORD, 'Plains']);
    g.act(0).activate(SWORD, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.attached(SWORD, BEARS);
    g.expect.invariants();
  });

  test('it lifts the timing of equip abilities only, not of another sorcery-speed ability', () => {
    const g = scenario()
      .define(shikari)
      .define(
        creature('SYNTHETIC Slow Worker', [
          {
            kind: 'activated',
            cost: [{ kind: 'mana', symbols: ['0'] }],
            effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
            timing: 'sorcery',
          },
        ]),
      )
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SHIKARI, 'SYNTHETIC Slow Worker')
      .seat(1)
      .library(...LIBRARY)
      .at('beginningOfCombat', { active: 0, turn: 1 })
      .build();
    expect(activations(g, 0)).toEqual([]);
  });

  test('a player who does not control it gets no permission', () => {
    const g = at('beginningOfCombat', [SHIKARI], [BEARS, SWORD, 'Plains']);
    g.act(0).pass();
    expect(activations(g, 1)).toEqual([]);
  });

  test("it works on another player's turn", () => {
    const g = scenario({ seats: 3 })
      .define(shikari)
      .define(sword)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SHIKARI, BEARS, SWORD, 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).activate(SWORD, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.attached(SWORD, BEARS);
  });
});

describe('"Attach all Equipment you control to ~." (CR 701.3a, 701.3b)', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(knight)
      .define(sword)
      .define(axe)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(KNIGHT, BEARS, 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield(SWORD, { attachedTo: BEARS })
      .battlefield(AXE)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SWORD)
      .seat(2)
      .library(...LIBRARY)
      .at('beginningOfCombat', { active: 0, turn: 1 })
      .build();

  test('every Equipment I control moves to it, others stay, and it gains double strike', () => {
    const g = board();
    g.act(0).activate(KNIGHT, { pay: true });
    g.passAll();
    const mine = g.state.battlefield
      .map((id) => g.state.objects[id])
      .filter((o) => o !== undefined && o.attachedTo !== null);
    expect(mine).toHaveLength(2);
    g.expect.attached(AXE, KNIGHT);
    g.expect.derived(KNIGHT, { keywords: ['doubleStrike'] });
    g.expect.invariants();
  });

  test('a second activation changes nothing (CR 701.3b)', () => {
    const g = board();
    g.act(0).activate(KNIGHT, { pay: true });
    g.passAll();
    const before = g.state.objects;
    g.act(0).activate(KNIGHT, { pay: true });
    g.passAll();
    for (const id of g.state.battlefield) {
      expect(g.state.objects[id]?.attachedTo).toBe(before[id]?.attachedTo);
    }
  });
});
