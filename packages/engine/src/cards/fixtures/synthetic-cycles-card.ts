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
  // "Cycling abilities you activate cost {1} less to activate." (CR 702.29a, 601.2f)
  singleFace({
    name: 'SYNTHETIC Cycle Discounter',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Cycling abilities you activate cost {1} less to activate.',
    abilities: [
      { kind: 'static', static: { kind: 'abilityCostReduction', abilities: 'cycling', amount: 1 } },
    ],
  }),
  // "You may pay {1} rather than pay the cycling cost of the first card you cycle each turn." (CR 702.29a, 118.9)
  singleFace({
    name: 'SYNTHETIC Cycle Swap First',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Bird'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      'You may pay {1} rather than pay the cycling cost of the first card you cycle each turn.',
    abilities: [
      {
        kind: 'static',
        static: { kind: 'cyclingCostReplacement', cost: ['1'], firstEachTurn: true },
      },
    ],
  }),
  // "As long as you have seven or more cards in hand, you may pay {0} rather than pay cycling costs." (CR 702.29a, 118.9)
  singleFace({
    name: 'SYNTHETIC Cycle Swap Free',
    manaCost: ['1', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'As long as you have seven or more cards in hand, you may pay {0} rather than pay cycling costs.',
    abilities: [
      {
        kind: 'static',
        static: { kind: 'cyclingCostReplacement', cost: ['0'] },
        condition: {
          kind: 'amountIs',
          amount: {
            kind: 'countOf',
            filter: { zone: 'hand', controller: 'you' },
          },
          compare: { cmp: 'atLeast', value: 7 },
        },
      },
    ],
  }),
  // "You gain life equal to the number of cards with a cycling ability in your graveyard." (`ObjectFilter.hasCycling`, CR 702.29a, 702.29e)
  singleFace({
    name: 'SYNTHETIC Cycle Count',
    manaCost: ['W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      'You gain life equal to the number of cards with a cycling ability in your graveyard.',
    spell: {
      effect: {
        kind: 'gainLife',
        player: YOU,
        amount: {
          kind: 'countOf',
          filter: { zone: 'graveyard', controller: 'you', hasCycling: true },
        },
      },
    },
  }),
  // "Return target card with a cycling ability from your graveyard to your hand." (`ObjectFilter.hasCycling` as a target)
  singleFace({
    name: 'SYNTHETIC Cycle Recall',
    manaCost: ['W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Return target card with a cycling ability from your graveyard to your hand.',
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'graveyard', controller: 'you', hasCycling: true },
          },
        },
      ],
      effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
    },
  }),
  // "At the beginning of your end step, if you cycled two or more cards this turn, you gain 3 life." (`cardsCycledThisTurn`, CR 702.29a, 603.4)
  singleFace({
    name: 'SYNTHETIC Cycle Streak',
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      'At the beginning of your end step, if you cycled two or more cards this turn, you gain 3 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'endStep', whose: 'you' },
        interveningIf: { kind: 'cardsCycledThisTurn', atLeast: 2 },
        effect: { kind: 'gainLife', player: YOU, amount: 3 },
      },
    ],
  }),
];
