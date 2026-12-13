/**
 * SYNTHETIC CARDS FOR THE QUEST-COUNTER GRAVEYARD PERMISSION (Science! deck, Arcade Gannon). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `playFromGraveyardOnceEachTurn` with `manaValueAtMost`: a creature that lets its controller cast an artifact or Human spell with mana value at most the
 * quest counters on it from their graveyard once each turn, and cards of each shape the permission reads (an artifact, a Human, a non-Human creature, an artifact creature that is a
 * Human). Names start with "SYNTHETIC "; oracleId is null. The cards package checks that the grammar lowers the real Oracle text to the same permission.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_QUEST_RECALLER_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Quest Recaller',
    manaCost: ['W'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 1,
    oracleText:
      'Once during each of your turns, you may cast an artifact or Human spell from your graveyard with mana value less than or equal to the number of quest counters on this creature.',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'playFromGraveyardOnceEachTurn',
          cast: { anyOf: [{ types: ['artifact'] }, { subtypes: ['Human'] }] },
          manaValueAtMost: { kind: 'countersOn', of: { kind: 'this' }, counter: 'quest' },
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Quest Trinket',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
  }),
  singleFace({
    name: 'SYNTHETIC Quest Gadget',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
  }),
  singleFace({
    name: 'SYNTHETIC Quest Squire',
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: '',
  }),
  singleFace({
    name: 'SYNTHETIC Quest Hound',
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Dog'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: '',
  }),
];
