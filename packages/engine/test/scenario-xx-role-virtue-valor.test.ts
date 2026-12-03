// Virtue and Valor (issue 139), group A: the Virtuous Role and the Monster Role, predefined Aura tokens like the Wicked Role (CR 111.10, 303.7; the rule text was not available to this
// build, so the texts follow the reminder text of the real cards, Ellivere of the Wild Court and Syr Armont, the Redeemer, and are unverified against the rules file), and the static
// group "Enchanted creatures you control get +1/+1" (Syr Armont, CR 303.4).
// Cards: the SYNTHETIC Role Makers, Enchantment Lord and Plain Enchantment of this file, and the real Grizzly Bears.
import { describe, expect, test } from 'vitest';
import type { Ability, TokenPreset } from '../src/ast/types';
import { validateCardStructure } from '../src/ast/validate';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const makerOf = (name: string, preset: TokenPreset) =>
  singleFaceCard({
    name,
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['0'] }],
        targets: [
          {
            id: 't1',
            min: 1,
            max: 1,
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        effect: {
          kind: 'createToken',
          token: { kind: 'preset', preset },
          count: 1,
          attachTo: { kind: 'target', id: 't1' },
        },
      } as Ability,
    ],
  });

const MONSTER_MAKER = 'SYNTHETIC Monster Maker';
const VIRTUOUS_MAKER = 'SYNTHETIC Virtuous Maker';
const LORD = 'SYNTHETIC Enchantment Lord';
const PLAIN = 'SYNTHETIC Plain Enchantment';
const monsterMaker = makerOf(MONSTER_MAKER, 'Monster Role');
const virtuousMaker = makerOf(VIRTUOUS_MAKER, 'Virtuous Role');

const lord = singleFaceCard({
  name: LORD,
  manaCost: ['2'],
  types: ['enchantment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Enchanted creatures you control get +1/+1.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], controller: 'you', enchanted: true },
        },
        power: 1,
        toughness: 1,
      },
    },
  ],
});

const plain = singleFaceCard({
  name: PLAIN,
  manaCost: ['1'],
  types: ['enchantment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Test.',
  abilities: [],
});

const board = (...mine: string[]) =>
  scenario()
    .define(monsterMaker)
    .define(virtuousMaker)
    .define(lord)
    .define(plain)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(MONSTER_MAKER, VIRTUOUS_MAKER, BEARS, 'Mountain', ...mine)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(PLAIN)
    .at('precombatMain', { active: 0 })
    .build();

describe('the Monster Role token', () => {
  test('it gives +1/+1 and trample to the creature it is attached to', () => {
    const g = board();
    g.expect.derived(BEARS, { keywords: [] });
    g.act(0).activate(MONSTER_MAKER, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pt(BEARS, 3, 3);
    g.expect.derived(BEARS, { keywords: ['trample'] });
    g.expect.invariants();
  });
});

describe('the Virtuous Role token', () => {
  test('it gives +1/+1 for each enchantment its controller controls, the Role itself counts', () => {
    const g = board(PLAIN);
    g.act(0).activate(VIRTUOUS_MAKER, { targets: [BEARS], pay: true });
    g.passAll();
    // The Role and the Plain Enchantment of seat 0; the one of seat 1 is not counted.
    g.expect.pt(BEARS, 4, 4);
    g.expect.invariants();
  });
});

describe('a static group of enchanted creatures (CR 303.4)', () => {
  test('only a creature with an Aura attached is affected', () => {
    const g = board(LORD);
    g.expect.pt(BEARS, 2, 2);
    g.act(0).activate(MONSTER_MAKER, { targets: [BEARS], pay: true });
    g.passAll();
    // Monster Role +1/+1, the Lord +1/+1.
    g.expect.pt(BEARS, 4, 4);
    g.expect.invariants();
  });

  test('an enchanted creature of an opponent is not one "you control"', () => {
    const g = scenario()
      .define(monsterMaker)
      .define(lord)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(MONSTER_MAKER, LORD, 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(MONSTER_MAKER, { targets: [BEARS], pay: true });
    g.passAll();
    // Only the Monster Role: the Lord's controller does not control the Bears.
    g.expect.pt(BEARS, 3, 3);
    g.expect.invariants();
  });
});

describe('the structure check', () => {
  test('the Role makers and the enchanted-creatures group are accepted', () => {
    for (const card of [monsterMaker, virtuousMaker, lord]) {
      expect(validateCardStructure(card).map((i) => i.message)).toEqual([]);
    }
  });
});
