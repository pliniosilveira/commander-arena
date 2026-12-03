// Virtue and Valor deck (issue 139), group B, Liberated Livestock: "When this creature dies, create a 1/1 Cat, a 1/1 Bird and a 2/4 Ox token. For each of those tokens, you may put an Aura
// card from your hand and/or graveyard onto the battlefield attached to it."
// Pins: CR 608.2c and CR 400.7j ("those tokens" are the objects the instruction before made), CR 303.4f and CR 303.4g (the Aura enters attached to the token, which is no choice of the Aura's
// controller; an Aura that cannot enchant the token stays where it is, and is not offered), CR 608.2d (the controller chooses the cards as the effect resolves).
// Cards: the SYNTHETIC cards of this file, the real Lightning Bolt, Mountain and Plains.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { chooseCardsDecision } from './pending-helpers';

const LIVESTOCK = 'SYNTHETIC Livestock';
const HAND_AURA = 'SYNTHETIC Hand Creature Aura'; // Enchant creature
const GRAVE_AURA = 'SYNTHETIC Graveyard Creature Aura'; // Enchant creature
const LAND_AURA = 'SYNTHETIC Land Aura'; // Enchant land
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

const token = (name: string, power: number, toughness: number) => ({
  kind: 'createToken' as const,
  token: {
    kind: 'custom' as const,
    definition: {
      name,
      manaCost: null,
      supertypes: [],
      types: ['creature' as const],
      subtypes: [name],
      colors: ['W' as const],
      power,
      toughness,
      loyalty: null,
      defense: null,
      oracleText: '',
      abilities: [],
    },
  },
  count: 1,
});

const livestock = singleFaceCard({
  name: LIVESTOCK,
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Cat'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC dies trigger of Liberated Livestock',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          token('Cat', 1, 1),
          token('Bird', 1, 1),
          token('Ox', 2, 4),
          {
            kind: 'forEachCreatedToken',
            effect: {
              kind: 'moveToZone',
              objects: {
                kind: 'choose',
                filter: { zone: 'hand', subtypes: ['Aura'], controller: 'you' },
                optional: true,
                alsoGraveyard: true,
              },
              to: 'battlefield',
              controller: 'you',
              attachTo: { kind: 'moved' },
            },
          },
        ],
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

describe('Liberated Livestock (CR 608.2c, 303.4f)', () => {
  test('the card validates', () => {
    expect(validateCard(livestock)).toEqual([]);
  });

  const board = () => {
    const g = scenario()
      .define(livestock)
      .define(aura(HAND_AURA, 'creature'))
      .define(aura(GRAVE_AURA, 'creature'))
      .define(aura(LAND_AURA, 'land'))
      .seat(0)
      .hand(BOLT, HAND_AURA, LAND_AURA)
      .library(...LIBRARY)
      .graveyard(GRAVE_AURA)
      .battlefield('Mountain', LIVESTOCK)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    // The controller bolts their own creature, so it dies.
    g.act(0).cast(BOLT, { targets: [LIVESTOCK], pay: true });
    g.passAll();
    g.passAll();
    return g;
  };

  test('each token offers the Auras that can enchant it, from the hand and the graveyard, and the Aura enters attached to it', () => {
    const g = board();
    // The first token: the Auras of the hand and of the graveyard that enchant a creature (not the land Aura).
    const first = chooseCardsDecision(g);
    expect(first.legal).toHaveLength(2);
    g.act(0).chooseCards(HAND_AURA);
    // The second token: only the Aura left in the graveyard.
    const second = chooseCardsDecision(g);
    expect(second.legal).toHaveLength(1);
    g.act(0).chooseCards({ name: GRAVE_AURA, zone: 'graveyard' });
    // The third token has no Aura left to offer: nobody is asked.
    g.expect.pending('priority', 0);
    g.expect.attached({ name: HAND_AURA, zone: 'battlefield' }, { name: 'Cat', seat: 0 });
    g.expect.attached({ name: GRAVE_AURA, zone: 'battlefield' }, { name: 'Bird', seat: 0 });
    // The land Aura could not enchant any of them and stays in the hand.
    g.expect.zone(LAND_AURA, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('"you may": declining for every token puts no Aura onto the battlefield', () => {
    const g = board();
    g.act(0).chooseCards();
    g.act(0).chooseCards();
    g.act(0).chooseCards();
    g.expect.pending('priority', 0);
    g.expect.zone(HAND_AURA, 'hand', { seat: 0 });
    g.expect.zone(GRAVE_AURA, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
