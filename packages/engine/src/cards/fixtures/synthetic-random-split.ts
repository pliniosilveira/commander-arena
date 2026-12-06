/**
 * SYNTHETIC CARD FOR THE RANDOM SPLIT (Vampiric Bloodline deck, group F). NOT A REAL MAGIC CARD.
 *
 * Invented for the test of `randomSplit`: three target creature cards in your graveyard, two of them returned to the battlefield at random and the other put on the bottom of your
 * library. The name starts with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_RANDOM_SPLIT_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Random Waltz',
    manaCost: ['1', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'Choose three target creature cards in your graveyard. Return two of them at random to the battlefield and put the other on the bottom of your library.',
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
          },
          min: 3,
          max: 3,
        },
      ],
      effect: {
        kind: 'randomSplit',
        objects: { kind: 'target', id: 't1' },
        count: 2,
        picked: 'battlefield',
        rest: 'libraryBottom',
      },
    },
  }),
];
