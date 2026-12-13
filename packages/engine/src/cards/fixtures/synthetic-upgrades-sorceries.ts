/**
 * SYNTHETIC CARDS FOR THE SORCERIES OF THE UPGRADES UNLEASHED NEON DYNASTY COMMANDER DECK. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of "each player shuffles all creatures they own into their library, each player who shuffled a nontoken creature reveals until a creature card and puts it onto
 * the battlefield" (`shuffleOwnedRevealUntil`) and "for each of up to X target creatures, create an Aura token attached to that creature" (`createToken.attachToEach`). Names start with
 * "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const COLLISION: Effect = {
  kind: 'shuffleOwnedRevealUntil',
  players: { kind: 'eachPlayer' },
  what: { types: ['creature'] },
  ifShuffled: { types: ['creature'], token: false },
  reveal: { types: ['creature'] },
};

export const SYNTHETIC_UPGRADES_SORCERIES_LIST: readonly CardDefinition[] = [
  // A sorcery that makes a creature token, for the tokens a shuffle of creatures meets.
  singleFace({
    name: 'SYNTHETIC Token Sorcery',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Create a 1/1 colorless Citizen creature token.',
    spell: {
      effect: {
        kind: 'createToken',
        count: 1,
        token: {
          kind: 'custom',
          definition: {
            name: 'Citizen',
            manaCost: null,
            supertypes: [],
            types: ['creature'],
            subtypes: ['Citizen'],
            colors: [],
            power: 1,
            toughness: 1,
            loyalty: null,
            defense: null,
            oracleText: '',
            abilities: [],
          },
        },
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Collision Round',
    manaCost: ['3', 'R', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'Each player shuffles all creatures they own into their library. Each player who shuffled a nontoken creature into their library this way reveals cards from the top of their library until they reveal a creature card, then puts that card onto the battlefield and the rest on the bottom of their library in a random order.',
    spell: { effect: COLLISION },
  }),
];
