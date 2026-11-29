/**
 * SYNTHETIC DISGUISE CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of Disguise (CR 702.168, 708): casting a card face down for {3} as a 2/2 with ward {2}, and turning it face up for its disguise cost. Names start with
 * "SYNTHETIC ", oracleId is null, and the text describes what the AST does; none of this is Oracle text. The disguise cost is the `disguise` alternative cost of the face
 * (`AlternativeCost`): the {3}, the ward and the special action are the engine's.
 */
import type { Cost } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const mana = (...symbols: string[]): Cost => ({ kind: 'mana', symbols });

export const SYNTHETIC_DISGUISE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Disguise Bear',
    manaCost: ['2', 'G', 'G'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 4,
    toughness: 4,
    oracleText: 'Disguise {1}{G}',
    alternativeCosts: [{ kind: 'disguise', cost: [mana('1', 'G')] }],
  }),
  // "When this creature enters, you gain 3 life." A face-down entry and a turn face up do not trigger it (CR 708.3, 702.168d); a face-up cast does.
  singleFace({
    name: 'SYNTHETIC Disguise Giver',
    manaCost: ['2', 'W'],
    types: ['creature'],
    subtypes: ['Cleric'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 1,
    oracleText: 'When this creature enters, you gain 3 life.\nDisguise {W}',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
      },
    ],
    alternativeCosts: [{ kind: 'disguise', cost: [mana('W')] }],
  }),
  // A land and an enchantment with disguise: face down the card is a creature spell and a creature permanent whatever it is face up (CR 702.168a, 708.4).
  singleFace({
    name: 'SYNTHETIC Disguise Grove',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Disguise {2}',
    alternativeCosts: [{ kind: 'disguise', cost: [mana('2')] }],
  }),
  singleFace({
    name: 'SYNTHETIC Disguise Ward',
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Disguise {W}',
    alternativeCosts: [{ kind: 'disguise', cost: [mana('W')] }],
  }),
];
