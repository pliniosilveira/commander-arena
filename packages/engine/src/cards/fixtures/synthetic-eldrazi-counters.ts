/**
 * SYNTHETIC CARDS FOR COUNTERS, AMOUNTS AND CONDITIONS OF THE ELDRAZI UNBOUND DECK (issue 130, group D). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of an `entersWithCounters` replacement that counts "the greatest number of creatures a player controls" (`greatestCountOfAnOpponent` with `anyPlayer`, CR 109.4,
 * 614.12), one that applies only if the spell was kicked (`onlyIfKicked`, CR 702.33d), and an activated ability with an "Activate only if you have no cards in hand" restriction
 * (CR 602.5b). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_ELDRAZI_COUNTERS_LIST: readonly CardDefinition[] = [
  // "This artifact enters with a number of suspect counters on it equal to the greatest number of creatures a player controls."
  singleFace({
    name: 'SYNTHETIC Crowd Journal',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText:
      'This artifact enters with a number of suspect counters on it equal to the greatest number of creatures a player controls.',
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersWithCounters',
          counter: 'suspect',
          count: {
            kind: 'greatestCountOfAnOpponent',
            filter: { types: ['creature'] },
            anyPlayer: true,
          },
        },
      },
    ],
  }),
  // "Kicker {3}. If this creature was kicked, it enters with a +1/+1 counter on it for each nonbasic land your opponents control."
  singleFace({
    name: 'SYNTHETIC Kicked Construct',
    manaCost: ['4'],
    types: ['artifact', 'creature'],
    subtypes: ['Construct'],
    colors: [],
    colorIdentity: [],
    power: 4,
    toughness: 4,
    oracleText:
      'Kicker {3}. If this creature was kicked, it enters with a +1/+1 counter on it for each nonbasic land your opponents control.',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'kicker', cost: [{ kind: 'mana', symbols: ['3'] }] } },
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersWithCounters',
          counter: '+1/+1',
          count: {
            kind: 'countOf',
            filter: { types: ['land'], notSupertypes: ['basic'], controller: 'opponent' },
          },
          onlyIfKicked: true,
        },
      },
    ],
  }),
  // "This creature enters with three +1/+1 counters on it if you didn't cast it from your hand." (CR 601.2a, 614.1c)
  singleFace({
    name: 'SYNTHETIC Hand Shy Golem',
    manaCost: ['2'],
    types: ['artifact', 'creature'],
    subtypes: ['Golem'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText:
      "This creature enters with three +1/+1 counters on it if you didn't cast it from your hand.",
    abilities: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersWithCounters',
          counter: '+1/+1',
          count: 3,
          unlessCastFromHand: true,
        },
      },
    ],
  }),
  // "{T}: Add {C}." with no basic land type: a nonbasic land of the opponents for the count above.
  singleFace({
    name: 'SYNTHETIC Odd Land',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: [],
    oracleText: '{T}: Add {C}.',
    abilities: [
      { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['C'] } },
    ],
  }),
  // "{2}{C}, {T}: Draw a card. Activate only if you have no cards in hand."
  singleFace({
    name: 'SYNTHETIC Empty-Hand Land',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{T}: Add {C}. {2}{C}, {T}: Draw a card. Activate only if you have no cards in hand.',
    abilities: [
      { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['C'] } },
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['2', 'C'] }, { kind: 'tap' }],
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        activateOnlyIf: {
          kind: 'amountIs',
          amount: { kind: 'countOf', filter: { zone: 'hand', controller: 'you' } },
          compare: { cmp: 'atMost', value: 0 },
        },
      },
    ],
  }),
];
