// "{2}{W}: Return this to its owner's hand. Activate only if this is on the battlefield or in your graveyard." (Skyblade's Boon, issue 1166): one activated ability that
// functions in two zones (`ActivatedAbility.alsoFunctionsInGraveyard`).
// Pins: CR 113.6b (an ability functions only from the zone or zones its text says), CR 602.2 (the controller of a permanent, the owner of a card in a graveyard, activates),
// CR 602.5b ("Activate only if ..."), CR 400.7 (a card that changed zones is a new object). Scryfall ruling (2021-06-18, Skyblade's Boon): if it moves to the other zone
// before the ability resolves, it is not returned. Cards: the SYNTHETIC "Homing Boon" and "Shatter Aura" of this file, the real Grizzly Bears and basic lands.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BOON = 'SYNTHETIC Homing Boon';
const BEARS = 'Grizzly Bears';

const boon = singleFaceCard({
  name: BOON,
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    "Enchant creature\nEnchanted creature gets +1/+1.\n{2}{W}: Return this Aura to its owner's hand. Activate only if this Aura is on the battlefield or in your graveyard.",
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'attached', types: ['creature'] },
        power: 1,
        toughness: 1,
      },
    },
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['2', 'W'] }],
      effect: { kind: 'moveToZone', objects: { kind: 'this' }, to: 'hand' },
      alsoFunctionsInGraveyard: true,
    },
  ],
});

const SHATTER = 'SYNTHETIC Shatter Aura';
const shatter = singleFaceCard({
  name: SHATTER,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Destroy target enchantment.',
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

const PLAINS = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('CR 113.6b: an activated ability that functions on the battlefield and in the graveyard', () => {
  test("from the battlefield: the Aura returns to its owner's hand", () => {
    const g = scenario()
      .seat(0)
      .define(boon)
      .battlefield(BEARS, ...PLAINS)
      .battlefield(BOON, { attachedTo: BEARS })
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .build();
    g.expect.pt(BEARS, 3, 3);
    g.act(0).activate(BOON, { pay: true });
    g.passAll();
    g.expect.zone(BOON, 'hand');
    g.expect.pt(BEARS, 2, 2);
  });

  test('from the graveyard: its owner activates it and the card returns to their hand', () => {
    const g = scenario()
      .seat(0)
      .define(boon)
      .battlefield(...PLAINS)
      .graveyard(BOON)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .build();
    g.act(0).activate(BOON, { pay: true });
    g.passAll();
    g.expect.zone(BOON, 'hand');
  });

  test("an opponent can not activate it from its owner's graveyard", () => {
    const g = scenario()
      .seat(0)
      .define(boon)
      .graveyard(BOON)
      .library('Plains', 'Plains')
      .seat(1)
      .battlefield(...PLAINS)
      .library('Plains', 'Plains')
      .build();
    g.act(0).pass();
    expect(g.act(1).try.activate({ name: BOON, seat: 0 }).ok).toBe(false);
  });

  test('not from the hand', () => {
    const g = scenario()
      .seat(0)
      .define(boon)
      .battlefield(...PLAINS)
      .hand(BOON)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .build();
    expect(g.act(0).try.activate(BOON).ok).toBe(false);
  });

  test('the ruling: activated on the battlefield, then destroyed in response, the card stays in the graveyard', () => {
    const g = scenario()
      .seat(0)
      .define(boon)
      .battlefield(BEARS, ...PLAINS)
      .battlefield(BOON, { attachedTo: BEARS })
      .library('Plains', 'Plains')
      .seat(1)
      .battlefield('Plains', 'Plains')
      .define(shatter)
      .hand(SHATTER)
      .library('Plains', 'Plains')
      .build();
    g.act(0).activate(BOON, { pay: true });
    g.act(0).pass();
    g.act(1).cast(SHATTER, { targets: [BOON], pay: true });
    g.passAll(); // the Shatter resolves: the Aura goes to the graveyard, a new object (CR 400.7)
    g.passAll(); // the ability resolves and finds nothing to return
    g.expect.zone(BOON, 'graveyard');
  });

  test('validateCard: only on an ability of the battlefield whose cost is mana', () => {
    const base = boon.faces[0];
    if (base === undefined) throw new Error('no face');
    const withAbility = (extra: object) =>
      validateCard({
        ...boon,
        faces: [
          {
            ...base,
            abilities: [
              ...base.abilities.slice(0, 2),
              {
                kind: 'activated',
                cost: [{ kind: 'mana', symbols: ['2', 'W'] }],
                effect: { kind: 'moveToZone', objects: { kind: 'this' }, to: 'hand' },
                alsoFunctionsInGraveyard: true,
                ...extra,
              },
            ],
          },
        ],
      } as never);
    expect(withAbility({})).toEqual([]);
    expect(withAbility({ functionsIn: 'hand' })).not.toEqual([]);
    expect(withAbility({ cost: [{ kind: 'tap' }] })).not.toEqual([]);
    expect(withAbility({ alsoFunctionsInGraveyard: 'yes' })).not.toEqual([]);
  });
});
