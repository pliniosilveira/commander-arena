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
