/**
 * SYNTHETIC CARDS FOR THE BARD DECK SUPPORT ISSUE (MISCELLANEOUS CARDS). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what was added to the engine: the cards a player exiles from the top of their library until their total mana value reaches a number
 * (`exileUntilFound` with `totalManaValue`, CR 701.13, 202.3). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of
 * these is the definition of a real card (the real ones are read from the golden corpus by the grammar, and have the same abilities).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_BARD_MISC_LIST: readonly CardDefinition[] = [
  // "Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 6 or greater."
  singleFace({
    name: 'SYNTHETIC Total Value Laughter',
    manaCost: ['2', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 6 or greater.',
    spell: {
      effect: {
        kind: 'exileUntilFound',
        players: { kind: 'eachOpponent' },
        filter: {},
        totalManaValue: 6,
      },
    },
  }),
];
