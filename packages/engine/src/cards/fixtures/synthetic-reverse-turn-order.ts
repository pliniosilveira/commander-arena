/**
 * SYNTHETIC CARDS FOR "REVERSE THE GAME'S TURN ORDER". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the effect `reverseTurnOrder` (Aeon Engine's rulings of 2019-08-23; CR 103.1 gives the default turn order): the artifact is the lever, and the
 * other cards read the turn order in the ways the tests pin (the order of "for each opponent", "each player discards"). Names start with "SYNTHETIC "; oracleId is null. The text
 * describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_REVERSE_TURN_ORDER_LIST: readonly CardDefinition[] = [
  // "{T}, Exile this artifact: Reverse the game's turn order." (the lever, without the enters-tapped clause)
  singleFace({
    name: 'SYNTHETIC Aeon Lever',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: "{T}, Exile this artifact: Reverse the game's turn order.",
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }, { kind: 'exileThis' }],
        effect: { kind: 'reverseTurnOrder' },
      },
    ],
  }),
  // "When this creature enters, for each opponent, tap up to one untapped creature you control. When you do, you gain control of target creature that player controls with
  // power less than or equal to the tapped creature's power for as long as you control this creature." (the order of the choices is the turn order from the controller)
  singleFace({
    name: 'SYNTHETIC Each Opponent Tapper',
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText:
      'When this creature enters, for each opponent, tap up to one untapped creature you control. When you do, gain control of target creature that player controls with power less than or equal to the tapped creature’s power for as long as you control this creature.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'tapForEachOpponent',
          filter: { types: ['creature'], controller: 'you', tapped: false },
          reflexive: {
            kind: 'reflexive',
            carriesMoved: true,
            targets: [
              {
                id: 't1',
                what: {
                  kind: 'object',
                  filter: {
                    types: ['creature'],
                    controller: 'triggerPlayer',
                    powerAtMostMoved: true,
                  },
                },
              },
            ],
            effect: {
              kind: 'gainControl',
              objects: { kind: 'target', id: 't1' },
              duration: 'forAsLongAsYouControlThis',
            },
          },
        },
      },
    ],
  }),
  // "Each player discards a card." (the order of the choices is APNAP, CR 101.4)
  singleFace({
    name: 'SYNTHETIC Round Table Discard',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Each player discards a card.',
    spell: { effect: { kind: 'discard', player: { kind: 'eachPlayer' }, count: 1 } },
  }),
  // "{T}: Until your next turn, each player may attack only the nearest opponent to the left and planeswalkers that player controls." (left and right are the seats as they sit)
  singleFace({
    name: 'SYNTHETIC Left Compass',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{T}: Until your next turn, each player may attack only the nearest opponent to the left and planeswalkers that player controls.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: {
          kind: 'attackOnlyNearestOpponent',
          direction: 'left',
          duration: 'untilYourNextTurn',
        },
      },
    ],
  }),
  // The same toward the right.
  singleFace({
    name: 'SYNTHETIC Right Compass',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{T}: Until your next turn, each player may attack only the nearest opponent to the right and planeswalkers that player controls.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: {
          kind: 'attackOnlyNearestOpponent',
          direction: 'right',
          duration: 'untilYourNextTurn',
        },
      },
    ],
  }),
  // "At the beginning of each upkeep, you gain 1 life." (the triggers of every player go on the stack in APNAP order, CR 603.3b)
  singleFace({
    name: 'SYNTHETIC Upkeep Pulse',
    manaCost: ['1'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: 'At the beginning of each upkeep, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'upkeep', whose: 'each' },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      },
    ],
  }),
];
