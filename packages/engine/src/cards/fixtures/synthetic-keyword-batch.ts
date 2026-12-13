/**
 * SYNTHETIC KEYWORD BATCH CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of Soulshift (CR 702.46a) and Modular (CR 702.43a): creatures that carry
 * them and the Spirit cards a soulshift trigger looks for. Names start with "SYNTHETIC "; oracleId
 * is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_KEYWORD_BATCH_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Soulshift Kami',
    manaCost: ['2', 'W'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: 'Soulshift 3',
    abilities: [{ kind: 'keyword', keyword: { kind: 'soulshift', count: 3 } }],
  }),
  singleFace({
    name: 'SYNTHETIC Double Soulshift Kami',
    manaCost: ['2', 'W'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: 'Soulshift 2, soulshift 4',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'soulshift', count: 2 } },
      { kind: 'keyword', keyword: { kind: 'soulshift', count: 4 } },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Small Spirit',
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC',
    abilities: [],
  }),
  singleFace({
    name: 'SYNTHETIC Large Spirit',
    manaCost: ['4', 'W'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 4,
    toughness: 4,
    oracleText: 'SYNTHETIC',
    abilities: [],
  }),
  singleFace({
    name: 'SYNTHETIC Modular Bot',
    manaCost: ['2'],
    types: ['artifact', 'creature'],
    subtypes: ['Construct'],
    colors: [],
    colorIdentity: [],
    power: 0,
    toughness: 0,
    oracleText: 'Modular 2',
    abilities: [{ kind: 'keyword', keyword: { kind: 'modular', count: 2 } }],
  }),
  singleFace({
    name: 'SYNTHETIC Double Modular Bot',
    manaCost: ['3'],
    types: ['artifact', 'creature'],
    subtypes: ['Construct'],
    colors: [],
    colorIdentity: [],
    power: 0,
    toughness: 0,
    oracleText: 'Modular 1, modular 1',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'modular', count: 1 } },
      { kind: 'keyword', keyword: { kind: 'modular', count: 1 } },
    ],
  }),
];
