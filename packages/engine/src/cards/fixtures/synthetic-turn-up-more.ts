/**
 * SYNTHETIC TURN-UP CARDS, PART TWO. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what a permanent turned face up carries with it (CR 701.40b, 708.8): the counters put on it as it is turned up, and the turn log that remembers it
 * ("a creature you control that was turned face up this turn"). Names start with "SYNTHETIC ", oracleId is null, and the text describes what the AST does.
 *
 * - A creature with morph whose face-up side has "As this creature is turned face up, put five +1/+1 counters on it."
 * - An enchantment: "Whenever a creature you control that was turned face up this turn deals combat damage to a player, draw a card."
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_TURN_UP_MORE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Turn-Up Hydra',
    manaCost: ['3', 'G', 'G'],
    types: ['creature'],
    subtypes: ['Hydra'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 0,
    toughness: 0,
    oracleText: 'As this creature is turned face up, put five +1/+1 counters on it.\nMorph {1}{G}',
    alternativeCosts: [{ kind: 'morph', cost: [{ kind: 'mana', symbols: ['1', 'G'] }] }],
    abilities: [
      {
        kind: 'replacement',
        replacement: { kind: 'asTurnedFaceUp', counter: '+1/+1', count: 5 },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Turn-Up Spotter',
    manaCost: ['2', 'G'],
    types: ['enchantment'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText:
      'Whenever a creature you control that was turned face up this turn deals combat damage to a player, draw a card.',
    abilities: [
      {
        kind: 'triggered',
        trigger: {
          kind: 'dealsCombatDamage',
          what: { types: ['creature'], controller: 'you', turnedFaceUpThisTurn: true },
          to: 'player',
        },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      },
    ],
  }),
];
