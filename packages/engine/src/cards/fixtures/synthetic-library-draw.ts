/**
 * SYNTHETIC CARD FOR "PAY LIFE OR PUT IT BACK". NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of `ObjectFilter.drawnThisTurn`, `handCards.filter` and `payLifeOrPutOnTop`: "At the beginning of your draw step, you may draw two additional cards. If you
 * do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library." Name starts with "SYNTHETIC "; oracleId is null. The
 * text describes what the AST does; it is not Oracle text, and this is not the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_LIBRARY_DRAW_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Library Draw',
    manaCost: ['1', 'G'],
    types: ['enchantment'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText:
      'At the beginning of your draw step, you may draw two additional cards. If you do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'draw', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'may', effect: { kind: 'draw', player: { kind: 'you' }, count: 2 } },
            {
              kind: 'conditional',
              condition: { kind: 'didPrevious' },
              effect: {
                kind: 'handCards',
                player: { kind: 'you' },
                count: 2,
                filter: { zone: 'hand', controller: 'you', drawnThisTurn: true },
              },
            },
            { kind: 'payLifeOrPutOnTop', objects: { kind: 'moved' }, life: 4 },
          ],
        },
      },
    ],
  }),
];
