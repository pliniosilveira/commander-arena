/**
 * SYNTHETIC GRAFT CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of Graft (CR 702.58a): creatures and a land that carry it. Names start
 * with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_GRAFT_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Graft Frog',
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Frog'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 0,
    toughness: 0,
    oracleText: 'Graft 3',
    abilities: [{ kind: 'keyword', keyword: { kind: 'graft', count: 3 } }],
  }),
  singleFace({
    name: 'SYNTHETIC Double Graft Frog',
    manaCost: ['2', 'G'],
    types: ['creature'],
    subtypes: ['Frog'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 0,
    toughness: 0,
    oracleText: 'Graft 1, graft 1',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'graft', count: 1 } },
      { kind: 'keyword', keyword: { kind: 'graft', count: 1 } },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Graft Land',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Graft 1',
    abilities: [{ kind: 'keyword', keyword: { kind: 'graft', count: 1 } }],
  }),
];
