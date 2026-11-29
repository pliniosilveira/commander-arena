/**
 * SYNTHETIC CARDS FOR THE PLAYERS WITH A COUNT THIS TURN. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Blame Game deck, counting group: "draw a card for each opponent who drew two or more cards this turn, then create a Treasure token for each opponent who
 * had two or more lands enter the battlefield under their control this turn" (`playerCount` of `playersWithTurnCount`). Names start with "SYNTHETIC "; oracleId is null. The text
 * describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Amount } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;

const count = (what: 'cardsDrawn' | 'landsEntered'): Amount => ({
  kind: 'playerCount',
  of: { kind: 'playersWithTurnCount', of: { kind: 'eachOpponent' }, what, atLeast: 2 },
});

export const SYNTHETIC_TURN_COUNT_PLAYERS_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Share Keeper',
    manaCost: ['2', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      'At the beginning of each end step, draw a card for each opponent who drew two or more cards this turn, then create a Treasure token for each opponent who had two or more lands enter the battlefield under their control this turn.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'endStep', whose: 'each' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'draw', player: YOU, count: count('cardsDrawn') },
            {
              kind: 'createToken',
              token: { kind: 'preset', preset: 'Treasure' },
              count: count('landsEntered'),
            },
          ],
        },
      },
    ],
  }),
];
