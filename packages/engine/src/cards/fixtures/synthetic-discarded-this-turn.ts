/**
 * SYNTHETIC CARDS FOR THE PLAYERS WHO DISCARDED THIS TURN AND FOR OVERLOAD ON A PLAYER SLOT. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Tinybones deck (issue 1139): "if a player discarded a card this turn" and "if an opponent discarded a card this turn" (`aPlayerDiscardedThisTurn`,
 * CR 701.9, 603.4) on end step triggers, and an overload spell whose target is a player ("target player discards two cards" becomes "each player discards two cards", CR 702.96a).
 * Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;
const T1 = { kind: 'target', id: 't1' } as const;
const mana = (...symbols: string[]) => [{ kind: 'mana', symbols }] as const;

export const SYNTHETIC_DISCARDED_THIS_TURN_LIST: readonly CardDefinition[] = [
  // "At the beginning of each end step, if a player discarded a card this turn, you gain 2 life."
  singleFace({
    name: 'SYNTHETIC Discard Sentry',
    manaCost: ['1', 'B'],
    types: ['enchantment'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'At the beginning of each end step, if a player discarded a card this turn, you gain 2 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'endStep', whose: 'each' },
        interveningIf: { kind: 'aPlayerDiscardedThisTurn' },
        effect: { kind: 'gainLife', player: YOU, amount: 2 },
      },
    ],
  }),
  // "At the beginning of each end step, if an opponent discarded a card this turn, you draw a card and you lose 1 life."
  singleFace({
    name: 'SYNTHETIC Opponent Discard Watcher',
    manaCost: ['2', 'B'],
    types: ['enchantment'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'At the beginning of each end step, if an opponent discarded a card this turn, you draw a card and you lose 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'endStep', whose: 'each' },
        interveningIf: { kind: 'aPlayerDiscardedThisTurn', opponent: true },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'draw', player: YOU, count: 1 },
            { kind: 'loseLife', player: YOU, amount: 1 },
          ],
        },
      },
    ],
  }),
  // "Target player discards a card."
  singleFace({
    name: 'SYNTHETIC Mind Strip',
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Target player discards a card.',
    spell: {
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: { kind: 'discard', player: T1, count: 1 },
    },
  }),
  // "Target player discards two cards. Overload {1}{B}" (each player discards two cards when overloaded).
  singleFace({
    name: 'SYNTHETIC Overload Rake',
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Target player discards two cards. Overload {1}{B}',
    alternativeCosts: [{ kind: 'overload', cost: mana('1', 'B') }],
    spell: {
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: { kind: 'discard', player: T1, count: 2 },
    },
  }),
  // "Target opponent loses 2 life. Overload {2}{B}" (each opponent loses 2 life when overloaded).
  singleFace({
    name: 'SYNTHETIC Overload Leech',
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Target opponent loses 2 life. Overload {2}{B}',
    alternativeCosts: [{ kind: 'overload', cost: mana('2', 'B') }],
    spell: {
      targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
      effect: { kind: 'loseLife', player: T1, amount: 2 },
    },
  }),
];
