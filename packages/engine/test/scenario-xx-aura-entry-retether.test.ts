// Virtue and Valor deck (issue 139), group B, Retether: "Return each Aura card from your graveyard to the battlefield. Only creatures can be enchanted this way."
// Pins: CR 303.4f and CR 303.4g (each Aura chooses what it enchants as it enters, among what its enchant ability and the effect allow; one with nothing to enchant stays where it is).
// Cards: the SYNTHETIC cards of this file, the real Grizzly Bears, Mountain and Plains.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const RETETHER = 'SYNTHETIC Retether Sorcery';
const CREATURE_AURA = 'SYNTHETIC Creature Aura'; // Enchant creature
const LAND_AURA = 'SYNTHETIC Land Aura'; // Enchant land
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

const retether = (restricted: boolean) =>
  singleFaceCard({
    name: RETETHER,
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'SYNTHETIC return of every Aura card',
    abilities: [],
    spell: {
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'each',
          filter: { zone: 'graveyard', subtypes: ['Aura'], controller: 'you' },
        },
        to: 'battlefield',
        controller: 'you',
        ...(restricted ? { hostTypes: ['creature'] as const } : {}),
      },
    },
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

describe('Retether (CR 303.4f, 303.4g)', () => {
  test('the card validates', () => {
    expect(validateCard(retether(true))).toEqual([]);
  });

  test('hostTypes with no move to the battlefield is refused', () => {
    const bad = singleFaceCard({
      name: 'SYNTHETIC Bad Retether',
      manaCost: ['1'],
      types: ['sorcery'],
      colors: [],
      colorIdentity: [],
      oracleText: '',
      abilities: [],
      spell: {
        effect: {
          kind: 'moveToZone',
          objects: { kind: 'each', filter: { zone: 'graveyard', controller: 'you' } },
          to: 'hand',
          hostTypes: ['creature'],
        },
      },
    });
    expect(validateCard(bad)).not.toEqual([]);
  });

  const board = (restricted: boolean) =>
    scenario()
      .define(retether(restricted))
      .define(aura(CREATURE_AURA, 'creature'))
      .define(aura(LAND_AURA, 'land'))
      .seat(0)
      .hand(RETETHER)
      .library(...LIBRARY)
      .battlefield('Mountain', BEARS)
      .graveyard(CREATURE_AURA)
      .graveyard(LAND_AURA)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('every Aura that can enchant a creature returns attached to it; one that cannot stays', () => {
    const g = board(true);
    g.act(0).cast(RETETHER, { pay: true });
    g.passAll();
    g.expect.attached(CREATURE_AURA, { name: BEARS, seat: 0 });
    // "Enchant land" would be legal on the Plains, but only creatures can be enchanted this way.
    g.expect.zone(LAND_AURA, 'graveyard', { seat: 0 });
  });

  test('without the restriction the land Aura enters on the land', () => {
    const g = board(false);
    g.act(0).cast(RETETHER, { pay: true });
    g.passAll();
    g.expect.attached(CREATURE_AURA, { name: BEARS, seat: 0 });
    g.expect.attached(LAND_AURA, { name: 'Mountain', seat: 0 });
  });
});

describe('a creature with protection from the Aura is not a legal object to enchant (CR 303.4f, 702.16)', () => {
  const KNIGHT = 'SYNTHETIC White Ward Knight'; // 2/2, protection from white
  const knight = singleFaceCard({
    name: KNIGHT,
    manaCost: ['1', 'B'],
    types: ['creature'],
    subtypes: ['Knight'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 2,
    toughness: 2,
    oracleText: 'Protection from white',
    abilities: [{ kind: 'keyword', keyword: { kind: 'protection', from: 'color', colors: ['W'] } }],
  });
  const withKnight = (...creatures: string[]) =>
    scenario()
      .define(retether(true))
      .define(aura(CREATURE_AURA, 'creature'))
      .define(knight)
      .seat(0)
      .hand(RETETHER)
      .library(...LIBRARY)
      .battlefield('Mountain', ...creatures)
      .graveyard(CREATURE_AURA)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the white Aura stays in the graveyard when the only creature has protection from white', () => {
    const g = withKnight(KNIGHT);
    g.act(0).cast(RETETHER, { pay: true });
    g.passAll();
    g.expect.zone(CREATURE_AURA, 'graveyard', { seat: 0 });
    g.expect.noEvent({ kind: 'attached' });
  });

  test('with another creature beside it, the Aura enchants that one without asking', () => {
    const g = withKnight(KNIGHT, BEARS);
    g.act(0).cast(RETETHER, { pay: true });
    g.passAll();
    g.expect.attached(CREATURE_AURA, { name: BEARS, seat: 0 });
  });
});
