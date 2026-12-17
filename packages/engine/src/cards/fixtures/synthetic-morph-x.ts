/**
 * SYNTHETIC MORPH {X} CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of a morph or megamorph cost with an {X} (CR 702.37a, 702.37b, 702.37e, 107.3) and of the amount `turnedUpX`, the X paid for it. Names start with
 * "SYNTHETIC ", oracleId is null, and the text describes what the AST does; none of this is Oracle text.
 *
 * - "SYNTHETIC Morph X Sweeper": a 4/3 with Morph {X}{B}{B} and "When this creature is turned face up, all creatures get -X/-X until end of turn."
 * - "SYNTHETIC Megamorph X Healer": a 2/2 with Megamorph {X}{G} and "When this creature is turned face up, you gain X life."
 * - "SYNTHETIC Morph X Hider": an instant, "Turn target creature you control face down."
 * - "SYNTHETIC Morph X Unmasker": an instant, "Turn target face-down creature you control face up." (an effect turns it up: no cost is paid, so X is 0)
 */
import type { Cost } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const mana = (...symbols: string[]): Cost => ({ kind: 'mana', symbols });
const THIS = { kind: 'this' } as const;

export const SYNTHETIC_MORPH_X_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Morph X Sweeper',
    manaCost: ['2', 'B', 'B'],
    types: ['creature'],
    subtypes: ['Insect'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 4,
    toughness: 3,
    oracleText:
      'Morph {X}{B}{B}\nWhen this creature is turned face up, all creatures get -X/-X until end of turn.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'turnedFaceUp', what: THIS },
        effect: {
          kind: 'modifyPt',
          objects: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
          power: { kind: 'times', factor: -1, of: { kind: 'turnedUpX' } },
          toughness: { kind: 'times', factor: -1, of: { kind: 'turnedUpX' } },
          duration: 'untilEndOfTurn',
        },
      },
    ],
    alternativeCosts: [{ kind: 'morph', cost: [mana('X', 'B', 'B')] }],
  }),
  singleFace({
    name: 'SYNTHETIC Megamorph X Healer',
    manaCost: ['2', 'G'],
    types: ['creature'],
    subtypes: ['Druid'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 2,
    toughness: 2,
    oracleText: 'Megamorph {X}{G}\nWhen this creature is turned face up, you gain X life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'turnedFaceUp', what: THIS },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: { kind: 'turnedUpX' } },
      },
    ],
    alternativeCosts: [{ kind: 'morph', megamorph: true, cost: [mana('X', 'G')] }],
  }),
  singleFace({
    name: 'SYNTHETIC Morph X Unmasker',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Turn target face-down creature you control face up.',
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you', facing: 'down' },
          },
        },
      ],
      effect: { kind: 'turnFaceUp', objects: { kind: 'target', id: 't1' } },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Morph X Hider',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Turn target creature you control face down.',
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you', facing: 'up' },
          },
        },
      ],
      effect: { kind: 'turnFaceDown', objects: { kind: 'target', id: 't1' } },
    },
  }),
];
