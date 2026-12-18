/**
 * SYNTHETIC CARDS FOR "PUT TARGET PERMANENT YOU OWN ON THE BOTTOM OF YOUR LIBRARY. REVEAL CARDS UNTIL YOU REVEAL A CARD THAT SHARES A CARD TYPE WITH THAT PERMANENT"
 * (CR 701.20, 205.2a, 608.2h, 303.4f). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the `revealUntil` filter `sharesCardTypeWith: 'target'` (the card types the target had as it last existed on the battlefield) and of an Aura found
 * by a reveal, which enters attached to a legal permanent. The sorcery is the spell as the engine runs it (the grammar's reading of the real text is compared with it); the
 * land is a land that is also a creature (a permanent with two card types that its card in the library does not have). Names start with "SYNTHETIC "; oracleId is null. The text
 * describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_LIBRARY_SCRAMBLE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Library Scramble',
    manaCost: ['3', 'G', 'G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText:
      'Put target permanent you own on the bottom of your library. Reveal cards from the top of your library until you reveal a card that shares a card type with that permanent. Put that card onto the battlefield and the rest on the bottom of your library in a random order.',
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', ownedByYou: true } },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'moveToZone',
            objects: { kind: 'target', id: 't1' },
            to: 'library',
            position: 'bottom',
          },
          { kind: 'revealUntil', filter: { sharesCardTypeWith: 'target' }, put: 'battlefield' },
        ],
      },
    },
  }),
  // A land that is also a creature while it is on the battlefield: its card in a library is a land and nothing else.
  singleFace({
    name: 'SYNTHETIC Living Land',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: [],
    oracleText: 'This land is a 1/1 creature in addition to its other types.',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'setTypes',
          subject: { kind: 'this' },
          types: ['creature'],
          additive: true,
        },
      },
      {
        kind: 'static',
        static: { kind: 'setPt', subject: { kind: 'this' }, power: 1, toughness: 1 },
      },
    ],
  }),
  // A permanent that is a token: it ceases to exist in a library (CR 111.7), so it has no card to be found there, yet it had a card type on the battlefield.
  singleFace({
    name: 'SYNTHETIC Treasure Maker',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Create a Treasure token.',
    spell: {
      effect: { kind: 'createToken', token: { kind: 'preset', preset: 'Treasure' }, count: 1 },
    },
  }),
];
