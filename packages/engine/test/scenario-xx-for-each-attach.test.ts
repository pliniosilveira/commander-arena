// Fallout deck (issue 139): "For each Aura and Equipment you control, you may attach it to a creature you control." (Inventory Management; the instruction is a SYNTHETIC creature here, the
// instant is the same effect).
// Pins: CR 608.2c (an instruction that goes through a set of objects, one after the other, the set read as the instruction comes up), CR 701.3a, 701.3b, 303.4b and 301.5c (what may be
// attached to what: an Aura only to what it could enchant, an Equipment only to a creature), CR 608.2d ("you may": the controller chooses the creature, or none, for each of them).
// Cards: the SYNTHETIC cards of this file, the real Grizzly Bears, Plains and Mountain.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { choosePermanentDecision } from './pending-helpers';

const ARRANGER = 'SYNTHETIC Arranger';
const AURA = 'SYNTHETIC Creature Aura';
const LAND_AURA = 'SYNTHETIC Land Aura';
const SWORD = 'SYNTHETIC Plain Sword';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const arranger = singleFaceCard({
  name: ARRANGER,
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText:
    'SYNTHETIC: when this enters, for each Aura and Equipment you control, you may attach it to a creature you control.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'forEachObject',
        objects: {
          kind: 'each',
          filter: {
            zone: 'battlefield',
            controller: 'you',
            anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
          },
        },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'chooseObjects',
              id: 'host',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
              count: 1,
            },
            { kind: 'attach', object: { kind: 'moved' }, to: { kind: 'chosen', id: 'host' } },
          ],
        },
      },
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

const board = () => {
  const g = scenario()
    .define(arranger)
    .define(aura(AURA, 'creature'))
    .define(aura(LAND_AURA, 'land'))
    .define(sword)
    .seat(0)
    .hand(ARRANGER)
    .library(...LIBRARY)
    .battlefield('Plains', BEARS, SWORD)
    .battlefield(AURA, { attachedTo: BEARS })
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
  g.act(0).cast(ARRANGER, { pay: true });
  g.passAll();
  return g;
};

describe('"For each Aura and Equipment you control, you may attach it to a creature you control." (CR 608.2c, 701.3a)', () => {
  test('the card validates', () => {
    expect(validateCard(arranger)).toEqual([]);
  });

  test('each Aura and Equipment asks for a creature, and moves to the one chosen (the Arranger itself too)', () => {
    const g = board();
    // Two objects to go through: the Aura, which is attached to the Bears, and the unattached Sword.
    choosePermanentDecision(g);
    g.act(0).choosePermanents(ARRANGER);
    choosePermanentDecision(g);
    g.act(0).choosePermanents(ARRANGER);
    g.expect.attached(AURA, ARRANGER);
    g.expect.attached(SWORD, ARRANGER);
    g.expect.invariants();
  });

  test('"you may": choosing no creature leaves the Aura and the Equipment where they are', () => {
    const g = board();
    g.act(0).choosePermanents();
    g.act(0).choosePermanents();
    g.expect.attached(AURA, BEARS);
    g.expect.attached(SWORD, null);
    g.expect.invariants();
  });

  test('an Equipment attached to a creature already (CR 701.3b) stays when the same creature is chosen', () => {
    const g = board();
    g.act(0).choosePermanents(BEARS);
    g.act(0).choosePermanents(BEARS);
    g.expect.attached(AURA, BEARS);
    g.expect.attached(SWORD, BEARS);
  });

  test('nothing is asked when the controller has no Aura or Equipment', () => {
    const g = scenario()
      .define(arranger)
      .seat(0)
      .hand(ARRANGER)
      .library(...LIBRARY)
      .battlefield('Plains', BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(ARRANGER, { pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
  });

  test('an Aura that cannot enchant the creature chosen stays (CR 303.4b)', () => {
    const g = scenario()
      .define(arranger)
      .define(aura(LAND_AURA, 'land'))
      .seat(0)
      .hand(ARRANGER)
      .library(...LIBRARY)
      .battlefield('Plains', BEARS)
      .battlefield(LAND_AURA, { attachedTo: 'Plains' })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(ARRANGER, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(BEARS);
    g.expect.attached(LAND_AURA, { name: 'Plains', zone: 'battlefield' });
    g.expect.invariants();
  });

  test("another player's Aura or Equipment is not gone through", () => {
    const g = scenario()
      .define(arranger)
      .define(sword)
      .seat(0)
      .hand(ARRANGER)
      .library(...LIBRARY)
      .battlefield('Plains', BEARS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SWORD)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(ARRANGER, { pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.attached(SWORD, null);
  });
});
