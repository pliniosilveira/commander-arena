/**
 * SYNTHETIC CARD FOR "EACH PLAYER ... UNLESS THEY SACRIFICE". NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of an `unlessPays` that each player of a group answers for themselves (CR 118.12a, 101.4, 701.21a): a `forEachPlayer` that runs as each with the `unlessPays` of
 * "you". Name starts with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;

export const SYNTHETIC_UNLESS_EACH_LIST: readonly CardDefinition[] = [
  // "At the beginning of your end step, each player loses 4 life unless they sacrifice a nontoken creature of their choice."
  singleFace({
    name: 'SYNTHETIC Grim Tithe',
    manaCost: ['2', 'B'],
    types: ['enchantment'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'At the beginning of your end step, each player loses 4 life unless they sacrifice a nontoken creature of their choice.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'endStep', whose: 'you' },
        effect: {
          kind: 'forEachPlayer',
          players: { kind: 'eachPlayer' },
          runsAs: 'each',
          effect: {
            kind: 'unlessPays',
            player: YOU,
            cost: [{ kind: 'sacrifice', what: { types: ['creature'], token: false } }],
            effect: { kind: 'loseLife', player: YOU, amount: 4 },
          },
        },
      },
    ],
  }),
  // "{0}: Create a 1/1 Soldier creature token." (a way for a test to put a token on the battlefield)
  singleFace({
    name: 'SYNTHETIC Token Press',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '{0}: Create a 1/1 Soldier creature token.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['0'] }],
        effect: {
          kind: 'createToken',
          token: {
            kind: 'custom',
            definition: {
              name: 'Soldier',
              manaCost: null,
              supertypes: [],
              types: ['creature'],
              subtypes: ['Soldier'],
              colors: [],
              power: 1,
              toughness: 1,
              loyalty: null,
              defense: null,
              oracleText: '',
              abilities: [],
            },
          },
          count: 1,
        },
      },
    ],
  }),
];
