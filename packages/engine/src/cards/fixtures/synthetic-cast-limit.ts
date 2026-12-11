/**
 * SYNTHETIC CAST LIMIT CARD. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of `castLimitPerTurn` (CR 101.2, 601.2, 604.1): a permanent that says how many spells of a kind each player can cast in a turn. The name starts with
 * "SYNTHETIC ", oracleId is null, and the text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_CAST_LIMIT_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Quiet Idol',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: "Each player can't cast more than one noncreature spell each turn.",
    abilities: [
      {
        kind: 'static',
        static: { kind: 'castLimitPerTurn', notOfTypes: ['creature'], max: 1 },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Quiet Idol of Sorcery',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: "Each player can't cast more than two instant or sorcery spells each turn.",
    abilities: [
      {
        kind: 'static',
        static: { kind: 'castLimitPerTurn', ofTypes: ['instant', 'sorcery'], max: 2 },
      },
    ],
  }),
];
