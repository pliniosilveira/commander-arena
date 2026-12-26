/**
 * SYNTHETIC CARDS FOR "FACES A VILLAINOUS CHOICE". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of CR 701.55: a spell each opponent faces, and a permanent that makes opponents face the choice an additional time (CR 701.55c).
 * Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; none of these is the definition of a real card.
 */
import type { TokenDefinition } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const DALEK: TokenDefinition = {
  name: 'Dalek',
  manaCost: null,
  supertypes: [],
  types: ['artifact', 'creature'],
  subtypes: ['Dalek'],
  colors: ['B'],
  power: 3,
  toughness: 3,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
};

export const SYNTHETIC_VILLAINOUS_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Villain Rite',
    manaCost: ['1', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'Each opponent faces a villainous choice — That player sacrifices a creature of their choice, or you create a 3/3 black Dalek artifact creature token.',
    spell: {
      effect: {
        kind: 'villainousChoice',
        players: { kind: 'eachOpponent' },
        options: [
          {
            label: 'sacrifice a creature',
            effect: {
              kind: 'sacrifice',
              player: { kind: 'chosenPlayer' },
              objects: { kind: 'choose', filter: { types: ['creature'] } },
            },
          },
          {
            label: 'let them create a Dalek',
            effect: { kind: 'createToken', token: { kind: 'custom', definition: DALEK }, count: 1 },
          },
        ],
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Twice Villain',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText:
      'If an opponent would face a villainous choice, they face that choice an additional time.',
    abilities: [{ kind: 'static', static: { kind: 'extraVillainousChoice' } }],
  }),
];
