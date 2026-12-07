/**
 * SYNTHETIC CARD FOR THE WIN CONDITION OF HAPPILY EVER AFTER (issue 140). NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of what the real card needs from the engine, written out by hand (the cards package checks that the grammar lowers the real Oracle text to these same
 * nodes): an enchantment whose upkeep trigger has an intervening "if" of three conditions (CR 603.4), the colors among permanents its controller controls (CR 105.2), the card
 * types among permanents and cards in the graveyard together (CR 205.2a) and a life total against the starting life total (CR 119.1, 903.7). Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_HAPPILY_EVER_AFTER_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Joyful Reunion',
    manaCost: ['2', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      'When this enchantment enters, each player gains 5 life and draws a card. At the beginning of your upkeep, if there are five colors among permanents you control, there are six or more card types among permanents you control and/or cards in your graveyard, and your life total is greater than or equal to your starting life total, you win the game.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'gainLife', player: { kind: 'eachPlayer' }, amount: 5 },
            { kind: 'draw', player: { kind: 'eachPlayer' }, count: 1 },
          ],
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'you' },
        interveningIf: {
          kind: 'and',
          terms: [
            {
              kind: 'amountIs',
              amount: { kind: 'colorsAmong', filter: { controller: 'you' } },
              compare: { cmp: 'equal', value: 5 },
            },
            {
              kind: 'amountIs',
              amount: {
                kind: 'cardTypesAmong',
                filter: { zone: 'graveyard', controller: 'you' },
                also: { zone: 'battlefield', controller: 'you' },
              },
              compare: { cmp: 'atLeast', value: 6 },
            },
            {
              kind: 'lifeTotal',
              compare: { cmp: 'atLeast', value: 0 },
              aboveStarting: true,
            },
          ],
        },
        effect: { kind: 'winGame', player: { kind: 'you' } },
      },
    ],
  }),
];
