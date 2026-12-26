/**
 * SYNTHETIC CARDS FOR PERMANENTS TURNED OR PUT FACE DOWN AS 2/2 CYBERMEN. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of CR 708: a spell that turns a creature face down, one that puts the top cards of an opponent's library onto the battlefield face down, and
 * one that returns the creature cards it milled that way. Names start with "SYNTHETIC "; oracleId is null. None of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_CYBERMAN_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Cyber Turn',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: "Turn target creature face down. It's a 2/2 Cyberman artifact creature.",
    spell: {
      targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
      effect: { kind: 'turnFaceDown', objects: { kind: 'target', id: 't1' }, as: 'cyberman' },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Cyber Harvest',
    manaCost: ['U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      "Put the top two cards of target opponent's library onto the battlefield face down under your control. They're 2/2 Cyberman artifact creatures.",
    spell: {
      targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
      effect: {
        kind: 'putTopFaceDown',
        player: { kind: 'target', id: 't1' },
        count: 2,
        as: 'cyberman',
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Cyber Levy',
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      "Each opponent mills two cards. Put all creature cards milled this way onto the battlefield face down under your control. They're 2/2 Cyberman artifact creatures.",
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'mill', player: { kind: 'eachOpponent' }, count: 2 },
          {
            kind: 'moveToZone',
            objects: { kind: 'movedMatching', filter: { types: ['creature'] } },
            to: 'battlefield',
            controller: 'you',
            faceDownAs: 'cyberman',
          },
        ],
      },
    },
  }),
];
