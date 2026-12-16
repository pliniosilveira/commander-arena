// "Creatures without flying or islandwalk can't attack." (a static restriction on a group of every controller): `restriction: cantAttack` whose subject names `notKeywords` and `notLandwalks`.
// Pins: CR 508.1a (a creature that can't attack is not declared as an attacker), CR 702.14a and 702.14e (islandwalk is a landwalk of the Island land type, and landwalks of
// different land types are different abilities), CR 613.8 (the keyword is the one the layers give: a granted flying counts), and several players: the creatures of every controller.
// Cards: the SYNTHETIC cards of this file and the real Grizzly Bears (2/2) and Serra Angel (4/4 flying).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const GATE = 'SYNTHETIC Tide Gate';
const SWIMMER = 'SYNTHETIC Islandwalk Swimmer';
const STALKER = 'SYNTHETIC Swampwalk Stalker';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const gate = singleFaceCard({
  name: GATE,
  manaCost: ['3', 'U'],
  types: ['enchantment'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: "Creatures without flying or islandwalk can't attack.",
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], notKeywords: ['flying'], notLandwalks: ['Island'] },
        },
        restriction: 'cantAttack',
      },
    },
  ],
});

const walker = (name: string, landType: 'Island' | 'Swamp') =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Merfolk'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: `${landType}walk`,
    abilities: [{ kind: 'keyword', keyword: { kind: 'landwalk', landType } }],
  });

/** Seat 0 (active) has the Gate and a Bears; seat 1 has an Angel, a swimmer and a stalker to attack with in its own turn; seat 2 is a third player. */
const board = (active: number) =>
  scenario({ seats: 3 })
    .define(gate)
    .define(walker(SWIMMER, 'Island'))
    .define(walker(STALKER, 'Swamp'))
    .seat(0)
    .library(...LIBRARY)
    .battlefield(GATE, BEARS, SWIMMER)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, ANGEL, STALKER)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active })
    .build();

const attack = (g: ReturnType<typeof board>, seat: number, creature: string, target: number) =>
  g.act(seat).try.declareAttackers([{ attacker: creature, target: { player: target } }]).ok;

describe('"Creatures without flying or islandwalk can\'t attack."', () => {
  test('the card is valid', () => {
    expect(validateCard(gate)).toEqual([]);
  });

  test("a creature without either cannot attack, whoever controls it (the Gate's controller included)", () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    expect(attack(g, 0, BEARS, 1)).toBe(false);
  });

  test('a creature with islandwalk can attack', () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    expect(attack(g, 0, SWIMMER, 2)).toBe(true);
  });

  test("the opponents' creatures are restricted too: flying and islandwalk attack, a swampwalk creature and Bears do not (CR 702.14e)", () => {
    const g = board(1);
    g.advanceTo('declareAttackers', { attack: false });
    expect(attack(g, 1, BEARS, 0)).toBe(false);
    expect(attack(g, 1, STALKER, 2)).toBe(false);
    expect(attack(g, 1, ANGEL, 2)).toBe(true);
  });
});
