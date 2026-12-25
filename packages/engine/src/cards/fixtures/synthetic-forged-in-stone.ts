/**
 * SYNTHETIC CARDS FOR THE FORGED IN STONE TESTS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the replacement effect that exiles what enters without being cast (CR 614.1a, 614.12), attaching a chosen Equipment to a new token, a named Equipment
 * token with abilities of its own, and a count of the lands named like a card exiled with a permanent. Names start with "SYNTHETIC "; oracleId is null. The text describes what
 * the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_FORGED_IN_STONE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Uncast Warden',
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Cleric'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: "If a nontoken creature would enter and it wasn't cast, exile it instead.",
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'exileUncastEnteringInstead',
          what: { types: ['creature'], token: false },
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Raise One',
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Return target card from your graveyard to the battlefield.',
    spell: {
      targets: [
        {
          id: 't1',
          min: 1,
          max: 1,
          what: { kind: 'object', filter: { zone: 'graveyard', controller: 'you' } },
        },
      ],
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'target', id: 't1' },
        to: 'battlefield',
        controller: 'you',
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Raise All',
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Return all creature cards from your graveyard to the battlefield.',
    spell: {
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'each',
          filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
        },
        to: 'battlefield',
        controller: 'you',
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Raise As Beast',
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Return target card from your graveyard to the battlefield as a 2/2 creature.',
    spell: {
      targets: [
        {
          id: 't1',
          min: 1,
          max: 1,
          what: { kind: 'object', filter: { zone: 'graveyard', controller: 'you' } },
        },
      ],
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'target', id: 't1' },
        to: 'battlefield',
        controller: 'you',
        asCreature: { power: 2, toughness: 2 },
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Copying Idol',
    manaCost: ['3'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'You may have this artifact enter as a copy of any creature on the battlefield.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersAsCopy',
          what: { types: ['creature'] },
          optional: true,
          duration: 'permanent',
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Grove Sprite',
    manaCost: [],
    types: ['land', 'creature'],
    subtypes: ['Forest'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: '(A land creature.)',
  }),
  singleFace({
    name: 'SYNTHETIC Echo Scythe',
    manaCost: ['1'],
    types: ['artifact'],
    subtypes: ['Equipment'],
    colors: [],
    colorIdentity: [],
    oracleText:
      'When this enters, search your library for a land card, exile it, then shuffle. Equipped creature gets +1/+1 for each land on the battlefield named like that card. Equip {1}',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'search',
          player: { kind: 'you' },
          filter: { types: ['land'] },
          destinations: [{ zone: 'exile', count: 1, linked: true }],
          max: 1,
          reveal: false,
          shuffle: true,
        },
      },
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          subject: { kind: 'attached' },
          power: { kind: 'linkedExileNameCount', cardType: 'land' },
          toughness: { kind: 'linkedExileNameCount', cardType: 'land' },
        },
      },
      { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['1'] }] } },
    ],
  }),
];
