/**
 * SYNTHETIC CARD FOR "REVEAL X CARDS, THEN -X/-X". NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of `handCards.anyNumber`: "When this creature enters, you may reveal X black cards in your hand. If you do, target creature gets -X/-X until end of turn." Name
 * starts with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and this is not the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_REVEAL_ANY_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Reveal Assassin',
    manaCost: ['2', 'B', 'B'],
    types: ['creature'],
    subtypes: ['Human', 'Assassin'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 2,
    toughness: 1,
    oracleText:
      'When this creature enters, you may reveal X black cards in your hand. If you do, target creature gets -X/-X until end of turn.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'handCards',
              player: { kind: 'you' },
              anyNumber: true,
              reveal: true,
              filter: { zone: 'hand', colors: ['B'] },
            },
            {
              kind: 'conditional',
              condition: { kind: 'didPrevious' },
              effect: {
                kind: 'modifyPt',
                objects: { kind: 'target', id: 't1' },
                power: { kind: 'times', factor: -1, of: { kind: 'movedCount' } },
                toughness: { kind: 'times', factor: -1, of: { kind: 'movedCount' } },
                duration: 'untilEndOfTurn',
              },
            },
          ],
        },
      },
    ],
  }),
];
