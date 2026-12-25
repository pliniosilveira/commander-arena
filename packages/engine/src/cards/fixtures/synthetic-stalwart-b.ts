/**
 * SYNTHETIC CARDS OF THE STALWART UNITY DECK, GROUP B. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the shapes of Collective Voyage, Veteran Explorer, Oath of Druids, Hushwing Gryff and Ludevic, Necro-Alchemist, and of creatures whose entering abilities
 * show what `entersDontTrigger` stops. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { Ability, ObjectFilter } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const BASIC_LAND: ObjectFilter = { types: ['land'], supertypes: ['basic'] };
const CREATURE: ObjectFilter = { types: ['creature'] };
const X = { kind: 'x' } as const;
const GAIN_ONE = { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } as const;

const back = (name: string) =>
  ({
    kind: 'moveToZone',
    objects: { kind: 'each', filter: { zone: 'graveyard', named: name } },
    to: 'battlefield',
  }) as const;
const ARRIVER_BACK = back('SYNTHETIC Arriver');
const GRYFF_BACK = back('SYNTHETIC Gryff');

function creature(name: string, abilities: readonly Ability[]): CardDefinition {
  return singleFace({
    name,
    manaCost: ['W'],
    types: ['creature'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC: see the AST.',
    abilities,
  });
}

function enchantment(name: string, abilities: readonly Ability[]): CardDefinition {
  return singleFace({
    name,
    manaCost: ['W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'SYNTHETIC: see the AST.',
    abilities,
  });
}

export const SYNTHETIC_STALWART_B_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Voyage',
    manaCost: ['G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'Join forces: each player searches for up to X basic lands, put tapped.',
    spell: {
      effect: {
        kind: 'payTogether',
        after: {
          kind: 'search',
          player: { kind: 'eachPlayer' },
          filter: BASIC_LAND,
          max: 1,
          maxAmount: X,
          destinations: [{ zone: 'battlefield', tapped: true, count: 'rest' }],
          reveal: false,
          shuffle: true,
        },
      },
    },
  }),
  creature('SYNTHETIC Explorer', [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      effect: {
        kind: 'search',
        player: { kind: 'eachPlayer' },
        optional: true,
        filter: BASIC_LAND,
        max: 2,
        destinations: [{ zone: 'battlefield', count: 2 }],
        reveal: false,
        shuffle: true,
      },
    },
  ]),
  enchantment('SYNTHETIC Oath', [
    {
      kind: 'triggered',
      trigger: { kind: 'upkeep', whose: 'each' },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'player',
            filter: 'opponentOfTriggerPlayer',
            moreThanTriggerPlayer: 'creatures',
          },
          chosenBy: 'triggerPlayer',
        },
      ],
      effect: {
        kind: 'playersMay',
        players: { kind: 'triggerPlayer' },
        runsAs: 'chooser',
        effect: { kind: 'revealUntil', filter: CREATURE, put: 'battlefield', rest: 'graveyard' },
      },
    },
  ]),
  creature('SYNTHETIC Gryff', [
    { kind: 'static', static: { kind: 'entersDontTrigger', filter: CREATURE } },
  ]),
  enchantment('SYNTHETIC Watcher', [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { types: ['creature'] } },
      effect: GAIN_ONE,
    },
  ]),
  enchantment('SYNTHETIC Permanent Watcher', [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { controller: 'you' } },
      effect: GAIN_ONE,
    },
  ]),
  enchantment('SYNTHETIC Batch Watcher', [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBatch', what: { controller: 'you' } },
      effect: GAIN_ONE,
    },
  ]),
  creature('SYNTHETIC Arriver', [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: GAIN_ONE,
    },
  ]),
  creature('SYNTHETIC Tapped Arriver', [
    { kind: 'replacement', replacement: { kind: 'entersTapped' } },
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: GAIN_ONE,
    },
  ]),
  // Returns every card named so from the graveyards at once (simultaneous entries).
  singleFace({
    name: 'SYNTHETIC Return Both',
    manaCost: ['W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'SYNTHETIC: return all creature cards from your graveyard to the battlefield.',
    spell: {
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'each', filter: { zone: 'graveyard', types: ['creature'] } },
        to: 'battlefield',
      },
    },
  }),
  // Returns the Arriver first and the Gryff afterwards, as two instructions.
  singleFace({
    name: 'SYNTHETIC Return In Turn',
    manaCost: ['W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'SYNTHETIC: return the Arriver, then the Gryff.',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [ARRIVER_BACK, GRYFF_BACK],
      },
    },
  }),
  creature('SYNTHETIC Ludevic', [
    {
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'each' },
      effect: {
        kind: 'conditional',
        condition: { kind: 'aPlayerLostLifeThisTurn', atLeast: 1, opponent: true },
        effect: {
          kind: 'playersMay',
          players: { kind: 'triggerPlayer' },
          runsAs: 'chooser',
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
      },
    },
  ]),
];
