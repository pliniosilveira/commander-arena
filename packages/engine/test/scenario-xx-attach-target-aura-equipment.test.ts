// Fallout deck (issue 139), Codsworth, Handy Helper: "{T}: Attach target Aura or Equipment you control to target creature you control. Activate only as a sorcery." (a SYNTHETIC
// creature carries the ability here).
// Pins: CR 701.3a (attach), 701.3b (what it is attached to already: nothing happens), 303.4b and 303.4d (an Aura that could not enchant the creature does not move), 602.5d (sorcery
// timing), rulings 2024-03-08 (the Aura or Equipment need not be attached to a creature you control when targeted; you control both targets).
// Cards: the SYNTHETIC cards of this file, the real Grizzly Bears and Plains.
import { describe, expect, test } from 'vitest';
import { getLegalActions, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const HELPER = 'SYNTHETIC Handy Robot';
const AURA = 'SYNTHETIC Creature Aura';
const LAND_AURA = 'SYNTHETIC Land Aura';
const SWORD = 'SYNTHETIC Plain Sword';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

const helper = singleFaceCard({
  name: HELPER,
  manaCost: ['2', 'W'],
  types: ['artifact', 'creature'],
  subtypes: ['Robot'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 3,
  oracleText:
    'SYNTHETIC: {T}: Attach target Aura or Equipment you control to target creature you control. Activate only as a sorcery.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'battlefield',
              controller: 'you',
              anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
            },
          },
        },
        {
          id: 't2',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          },
        },
      ],
      effect: {
        kind: 'attach',
        object: { kind: 'target', id: 't1' },
        to: { kind: 'target', id: 't2' },
      },
      timing: 'sorcery',
    },
  ],
});

const aura = (name: string, enchant: 'creature' | 'land') =>
  singleFaceCard({
    name,
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: `Enchant ${enchant}`,
    abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: { types: [enchant] } } }],
  });

const sword = singleFaceCard({
  name: SWORD,
  manaCost: ['1'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Equip {2}',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['2'] }] } },
  ],
});

const board = () =>
  scenario()
    .define(helper)
    .define(aura(AURA, 'creature'))
    .define(aura(LAND_AURA, 'land'))
    .define(sword)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(HELPER, BEARS, 'Plains', SWORD)
    .battlefield(AURA, { attachedTo: HELPER })
    .battlefield(LAND_AURA, { attachedTo: 'Plains' })
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

describe('"{T}: Attach target Aura or Equipment you control to target creature you control. Activate only as a sorcery." (CR 701.3a)', () => {
  test('the card validates', () => {
    expect(validateCard(helper)).toEqual([]);
  });

  test('an Equipment that is attached to nothing is attached to the creature chosen', () => {
    const g = board();
    g.act(0).activate(HELPER, { targets: [SWORD, BEARS] });
    g.passAll();
    g.expect.attached(SWORD, BEARS);
    g.expect.tapped(HELPER);
    g.expect.invariants();
  });

  test('an Aura attached to another creature moves to the creature chosen', () => {
    const g = board();
    g.act(0).activate(HELPER, { targets: [AURA, BEARS] });
    g.passAll();
    g.expect.attached(AURA, BEARS);
    g.expect.invariants();
  });

  test('an Aura that could not enchant the creature (enchant land) does not move (CR 303.4d)', () => {
    const g = board();
    g.act(0).activate(HELPER, { targets: [LAND_AURA, BEARS] });
    g.passAll();
    g.expect.attached(LAND_AURA, { name: 'Plains', zone: 'battlefield' });
    g.expect.invariants();
  });

  test('sorcery timing: it cannot be activated in the combat phase (CR 602.5d)', () => {
    const g = scenario()
      .define(helper)
      .define(sword)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(HELPER, BEARS, SWORD)
      .seat(1)
      .library(...LIBRARY)
      .at('beginningOfCombat', { active: 0, turn: 1 })
      .build();
    expect(getLegalActions(g.state, 0).filter((a) => a.kind === 'activate')).toEqual([]);
  });

  test("another player's Equipment cannot be targeted: it is not one I control", () => {
    const g = scenario()
      .define(helper)
      .define(sword)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(HELPER, BEARS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SWORD)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(getLegalActions(g.state, 0).filter((a) => a.kind === 'activate')).toEqual([]);
  });
});
