/**
 * SYNTHETIC CARDS FOR "WHENEVER YOU CYCLE A CARD". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the `cyclesCard` trigger (Timeless Wisdom deck, group "cycle triggers"): a card is cycled when it is discarded to pay the cost of
 * a cycling ability (CR 702.29a, 702.29c), and a card discarded any other way is not. Names start with "SYNTHETIC "; oracleId is null. The text describes what
 * the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;

export const SYNTHETIC_CYCLES_CARD_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Cycle Tithe',
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Whenever you cycle a card, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'cyclesCard', who: 'you' },
        effect: { kind: 'gainLife', player: YOU, amount: 1 },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Cycle Toll',
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Whenever a player cycles a card, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'cyclesCard', who: 'any' },
        effect: { kind: 'gainLife', player: YOU, amount: 1 },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Cycle First',
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Whenever you cycle a card for the first time each turn, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'cyclesCard', who: 'you', firstTimeEachTurn: true },
        effect: { kind: 'gainLife', player: YOU, amount: 1 },
      },
    ],
  }),
  // "Whenever you discard a noncreature, nonland card, you gain 1 life." (a filter of two excluded card types, CR 205.2, 701.9a)
  singleFace({
    name: 'SYNTHETIC Discard Spell Tithe',
    manaCost: ['1', 'B'],
    types: ['enchantment'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Whenever you discard a noncreature, nonland card, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'discarded', who: 'you', filter: { notTypes: ['creature', 'land'] } },
        effect: { kind: 'gainLife', player: YOU, amount: 1 },
      },
    ],
  }),
];
