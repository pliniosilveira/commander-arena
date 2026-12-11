/**
 * SYNTHETIC CARDS FOR THE BARD DECK SUPPORT ISSUE (MISCELLANEOUS CARDS). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what was added to the engine: the cards a player exiles from the top of their library until their total mana value reaches a number
 * (`exileUntilFound` with `totalManaValue`, CR 701.13, 202.3). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of
 * these is the definition of a real card (the real ones are read from the golden corpus by the grammar, and have the same abilities).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_BARD_MISC_LIST: readonly CardDefinition[] = [
  // "Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 6 or greater."
  singleFace({
    name: 'SYNTHETIC Total Value Laughter',
    manaCost: ['2', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Each opponent exiles cards from the top of their library until that player has exiled cards with total mana value 6 or greater.',
    spell: {
      effect: {
        kind: 'exileUntilFound',
        players: { kind: 'eachOpponent' },
        filter: {},
        totalManaValue: 6,
      },
    },
  }),
  // "When this enchantment enters, you become the monarch. At the beginning of your upkeep, any number of target players each mill two cards. If you're the monarch, each of those players mills
  //  ten cards instead."
  singleFace({
    name: 'SYNTHETIC Court of Mills',
    manaCost: ['1', 'U', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      "When this enchantment enters, you become the monarch. At the beginning of your upkeep, any number of target players each mill two cards. If you're the monarch, each of those players mills ten cards instead.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'becomeMonarch', player: { kind: 'you' } },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        targets: [{ id: 't1', what: { kind: 'player', filter: 'any' }, anyNumber: true }],
        effect: {
          kind: 'conditional',
          condition: {
            kind: 'playerHasDesignation',
            player: { kind: 'you' },
            designation: 'monarch',
          },
          effect: { kind: 'mill', player: { kind: 'target', id: 't1' }, count: 10 },
          else: { kind: 'mill', player: { kind: 'target', id: 't1' }, count: 2 },
        },
      },
    ],
  }),
];
