/**
 * SYNTHETIC CARDS FOR "WHENEVER YOU CREATE ONE OR MORE TOKENS FOR THE FIRST TIME EACH TURN". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the `tokenCreated` trigger with `firstTimeEachTurn` (Timeless Wisdom deck, Akim, the Soaring Wind; CR 111.2, 603.2). Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_TOKEN_FIRST_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Token First Tithe',
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      'Whenever you create one or more tokens for the first time each turn, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'tokenCreated', who: 'you', firstTimeEachTurn: true },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      },
    ],
  }),
];
