/**
 * SYNTHETIC CARDS FOR "IF YOU WOULD LOSE THE GAME, INSTEAD EXILE ~ AND YOUR LIFE TOTAL BECOMES N". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the replacement `loseGameInstead` (CR 104.3, 614.1a, 119.5). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it
 * is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const relic = (name: string, lifeTotal: number): CardDefinition =>
  singleFace({
    name,
    manaCost: ['4'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: `If you would lose the game, instead exile this artifact and your life total becomes ${lifeTotal}.`,
    abilities: [{ kind: 'replacement', replacement: { kind: 'loseGameInstead', lifeTotal } }],
  });

export const SYNTHETIC_LOSE_REPLACEMENT_LIST: readonly CardDefinition[] = [
  relic('SYNTHETIC Last Breath Relic', 1),
  relic('SYNTHETIC Last Breath Relic Two', 3),
];

/**
 * "When this creature is put into your graveyard from the battlefield, exile it and the top two cards of your library in a face-down pile. If you do, shuffle that pile and put it
 * back on top of your library." (`exilePileShuffleBack`; the real card uses six.)
 */
export const SYNTHETIC_PILE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Pile Knight',
    manaCost: ['2', 'W'],
    types: ['creature'],
    subtypes: ['Human', 'Knight'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText:
      'When this creature is put into your graveyard from the battlefield, exile it and the top two cards of your library in a face-down pile. If you do, shuffle that pile and put it back on top of your library.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'dies', what: { kind: 'this' }, graveyardOwner: 'you' },
        effect: { kind: 'exilePileShuffleBack', objects: { kind: 'thisCard' }, count: 2 },
      },
    ],
  }),
];
