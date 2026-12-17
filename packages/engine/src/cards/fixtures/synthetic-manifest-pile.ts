/**
 * SYNTHETIC MANIFEST PILE CARD. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of "exile all creature cards from target player's graveyard in a face-down pile, shuffle that pile, then manifest those cards" (CR 406.3, 701.24, 701.40a,
 * 701.40e): an `exile` with `faceDown`, then a `moveToZone` of what was `moved` with `random` and `faceDownAs` `manifest`. The name starts with "SYNTHETIC ", oracleId is null, and the
 * text describes what the AST does; none of this is Oracle text and none copies a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_MANIFEST_PILE_LIST: readonly CardDefinition[] = [
  // "Exile all creature cards from target player's graveyard face down, shuffle them, then manifest them."
  singleFace({
    name: 'SYNTHETIC Manifest Pile',
    manaCost: ['5', 'B', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      "Exile all creature cards from target player's graveyard in a face-down pile, shuffle that pile, then manifest those cards.",
    spell: {
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'exile',
            objects: {
              kind: 'each',
              filter: {
                zone: 'graveyard',
                types: ['creature'],
                owner: { kind: 'target', id: 't1' },
              },
            },
            faceDown: true,
          },
          {
            kind: 'moveToZone',
            objects: { kind: 'moved' },
            to: 'battlefield',
            faceDownAs: 'manifest',
            random: true,
          },
        ],
      },
    },
  }),
  // "Exile all creature cards from target player's graveyard in a face-down pile." (the exile alone)
  singleFace({
    name: 'SYNTHETIC Manifest Pile Hider',
    manaCost: ['3', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: "Exile all creature cards from target player's graveyard in a face-down pile.",
    spell: {
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'exile',
        objects: {
          kind: 'each',
          filter: { zone: 'graveyard', types: ['creature'], owner: { kind: 'target', id: 't1' } },
        },
        faceDown: true,
      },
    },
  }),
];
