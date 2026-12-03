// Virtue and Valor deck (issue 139), group B: Auras put onto the battlefield without being cast.
// Mantle of the Ancients: "When this Aura enters, return any number of target Aura and/or Equipment cards from your graveyard to the battlefield attached to enchanted creature."
// Pins: CR 303.4f and CR 303.4g (an Aura that enters by an effect that names its host is attached to it; one that cannot enchant it stays where it is), CR 303.4b (the enchanted creature is
// what the Aura with the ability is attached to), CR 301.5 (an Equipment is attached to a creature).
// Cards: the SYNTHETIC cards of this file, the real Grizzly Bears and Plains.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const MANTLE = 'SYNTHETIC Mantle Aura';
const CREATURE_AURA = 'SYNTHETIC Creature Aura'; // Enchant creature
const LAND_AURA = 'SYNTHETIC Land Aura'; // Enchant land
const SWORD = 'SYNTHETIC Plain Sword'; // Equipment
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

const mantle = singleFaceCard({
  name: MANTLE,
  manaCost: ['1'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC enters trigger of Mantle of the Ancients',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'graveyard',
              controller: 'you',
              anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
            },
          },
          anyNumber: true,
        },
      ],
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'target', id: 't1' },
        to: 'battlefield',
        controller: 'you',
        attachTo: { kind: 'attached' },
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
  oracleText: '',
  abilities: [],
});

describe('Mantle of the Ancients (CR 303.4f, 303.4b)', () => {
  test('the card validates', () => {
    expect(validateCard(mantle)).toEqual([]);
  });

  const board = (graveyard: readonly string[]) => {
    const b = scenario()
      .define(mantle)
      .define(aura(CREATURE_AURA, 'creature'))
      .define(aura(LAND_AURA, 'land'))
      .define(sword)
      .seat(0)
      .hand(MANTLE)
      .library(...LIBRARY)
      .battlefield('Plains', BEARS);
    for (const card of graveyard) b.graveyard(card);
    return b
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  const castMantle = (g: ReturnType<typeof board>, chosen: readonly string[]) => {
    g.act(0).cast(MANTLE, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseTargets(...chosen);
    g.passAll();
  };

  test('an Aura and an Equipment return attached to the enchanted creature', () => {
    const g = board([CREATURE_AURA, SWORD]);
    castMantle(g, [CREATURE_AURA, SWORD]);
    g.expect.attached(MANTLE, { name: BEARS, seat: 0 });
    g.expect.zone(CREATURE_AURA, 'battlefield', { seat: 0 });
    g.expect.attached(CREATURE_AURA, { name: BEARS, seat: 0 });
    g.expect.zone(SWORD, 'battlefield', { seat: 0 });
    g.expect.attached(SWORD, { name: BEARS, seat: 0 });
  });

  test('an Aura that cannot enchant a creature stays in the graveyard (CR 303.4g)', () => {
    const g = board([LAND_AURA, CREATURE_AURA]);
    castMantle(g, [LAND_AURA, CREATURE_AURA]);
    g.expect.zone(LAND_AURA, 'graveyard', { seat: 0 });
    g.expect.attached(CREATURE_AURA, { name: BEARS, seat: 0 });
  });

  test('any number includes none', () => {
    const g = board([CREATURE_AURA]);
    g.act(0).cast(MANTLE, { targets: [BEARS], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(CREATURE_AURA, 'graveyard', { seat: 0 });
    g.expect.attached(MANTLE, { name: BEARS, seat: 0 });
  });
});
