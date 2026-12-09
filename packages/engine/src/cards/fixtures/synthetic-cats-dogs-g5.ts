/**
 * SYNTHETIC CARDS FOR THE LIBRARY AND REVEAL EFFECTS OF THE CATS AND DOGS DECK. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Raining Cats and Dogs deck, group 5: "for each opponent, choose a creature with the greatest power among creatures that player controls, destroy those
 * creatures" (`chooseOnePerOpponentDestroy` with `greatest`), "whenever an opponent casts a spell, reveal the top card of your library, creature -> battlefield, otherwise you may put it on
 * the bottom" (`revealTop` with `otherwiseOptional`), the parley of each player revealing a card, a Citizen for each land and a pump for each nonland (`revealTopBranches` with `byBranch`),
 * and the shuffle of every owned permanent into the library followed by a reveal of as many cards (`shuffleOwnedRevealPut`). Names start with "SYNTHETIC "; oracleId is null. The text
 * describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Ability, Effect, TokenSpec } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const CITIZEN: TokenSpec = {
  kind: 'custom',
  definition: {
    name: 'Citizen',
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: ['Citizen'],
    colors: ['G', 'W'],
    power: 1,
    toughness: 1,
    loyalty: null,
    defense: null,
    oracleText: '',
    abilities: [],
  },
};

const creature = (
  name: string,
  power: number,
  toughness: number,
  abilities: readonly Ability[] = [],
  words = '',
): CardDefinition =>
  singleFace({
    name,
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Cat'],
    colors: [],
    colorIdentity: [],
    power,
    toughness,
    oracleText: words,
    abilities,
  });

const PARLEY: Effect = {
  kind: 'sequence',
  effects: [
    {
      kind: 'revealTopBranches',
      player: { kind: 'eachPlayer' },
      byBranch: true,
      branches: [
        {
          ifMatches: { types: ['land'] },
          onMatch: { kind: 'createToken', token: CITIZEN, count: 1 },
          asController: true,
        },
        {
          ifMatches: { notTypes: ['land'] },
          onMatch: {
            kind: 'modifyPt',
            objects: {
              kind: 'each',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
            },
            power: 1,
            toughness: 1,
            duration: 'untilEndOfTurn',
          },
          asController: true,
        },
      ],
    },
    { kind: 'draw', player: { kind: 'eachPlayer' }, count: 1 },
  ],
};

const WARP: Effect = {
  kind: 'shuffleOwnedRevealPut',
  players: { kind: 'eachPlayer' },
  stages: [
    { anyOf: [{ types: ['artifact'] }, { types: ['creature'] }, { types: ['land'] }] },
    { types: ['enchantment'] },
  ],
};

export const SYNTHETIC_CATS_DOGS_G5_LIST: readonly CardDefinition[] = [
  // "When this creature enters, for each opponent, choose a creature with the greatest power among creatures that player controls. Destroy those creatures."
  creature(
    'SYNTHETIC Culling Felidar',
    4,
    3,
    [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'chooseOnePerOpponentDestroy',
          filter: { types: ['creature'] },
          greatest: 'power',
        },
      },
    ],
    'When this creature enters, for each opponent, choose a creature with the greatest power among creatures that player controls. Destroy those creatures.',
  ),
  // Vanilla creatures of several sizes, for the choice of the greatest power.
  creature('SYNTHETIC Big Cat', 5, 5),
  creature('SYNTHETIC Big Cat Twin', 5, 2),
  creature('SYNTHETIC Small Cat', 2, 2),
  creature('SYNTHETIC Mid Cat', 3, 3),
  // "Whenever an opponent casts a spell, reveal the top card of your library. If it's a creature card, put it onto the battlefield. Otherwise, you may put that card on the bottom of your library."
  singleFace({
    name: 'SYNTHETIC Lurking Cats',
    manaCost: ['3', 'G'],
    types: ['enchantment'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText:
      "Whenever an opponent casts a spell, reveal the top card of your library. If it's a creature card, put it onto the battlefield. Otherwise, you may put that card on the bottom of your library.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'opponent' },
        effect: {
          kind: 'revealTop',
          player: { kind: 'you' },
          ifMatches: { types: ['creature'] },
          to: 'battlefield',
          otherwiseTo: 'bottom',
          otherwiseOptional: true,
        },
      },
    ],
  }),
  // "Parley - At the beginning of combat on your turn, each player reveals the top card of their library. For each land card revealed this way, you create a 1/1 green and white Citizen
  // creature token. Then creatures you control get +1/+1 until end of turn for each nonland card revealed this way. Then each player draws a card."
  creature('SYNTHETIC Parley Cat', 2, 2, [
    {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
      effect: PARLEY,
    },
  ]),
  // The shuffle of every owned permanent into the library, then the reveal of as many cards.
  singleFace({
    name: 'SYNTHETIC Warp Round',
    manaCost: ['2', 'R', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      "Each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library.",
    spell: { effect: WARP },
  }),
  // An Aura that enchants a creature, and one that enchants an enchantment, for the stages of the reveal.
  singleFace({
    name: 'SYNTHETIC Warp Aura',
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Enchant creature',
    abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } }],
  }),
  singleFace({
    name: 'SYNTHETIC Warp Ward',
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Enchant enchantment',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['enchantment'] } } },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Warp Shrine',
    manaCost: ['2'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
  }),
];
