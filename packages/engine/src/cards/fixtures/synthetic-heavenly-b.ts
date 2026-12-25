/**
 * SYNTHETIC HEAVENLY INFERNO (GROUP B) CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `abilityActivatedTimes` with a delayed sacrifice of the source, and of tokens for every player but a target. Names start with "SYNTHETIC "; oracleId is null. The text describes what the
 * AST does; it is not Oracle text.
 */
import type { TokenDefinition } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const DRAGON: TokenDefinition = {
  name: 'SYNTHETIC Wyrmling',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Dragon'],
  colors: ['R'],
  power: 5,
  toughness: 5,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
};

export const SYNTHETIC_HEAVENLY_B_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Toll Fiend',
    manaCost: ['B'],
    types: ['creature'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 6,
    toughness: 6,
    oracleText:
      'When it enters, discard your hand. Each opponent sacrifices a creature for each card discarded this way.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'discard',
              player: { kind: 'you' },
              count: { kind: 'countOf', filter: { zone: 'hand', controller: 'you' } },
            },
            {
              kind: 'sacrifice',
              objects: {
                kind: 'choose',
                filter: { types: ['creature'] },
                count: { kind: 'thisWay', what: 'discarded' },
              },
              player: { kind: 'eachOpponent' },
            },
          ],
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Pooled Flame',
    manaCost: ['R'],
    types: ['creature'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 5,
    toughness: 5,
    oracleText:
      'Join forces: whenever it attacks, each player may pay mana; +X/+0, the total paid.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { kind: 'this' } },
        effect: {
          kind: 'payTogether',
          after: {
            kind: 'modifyPt',
            objects: { kind: 'this' },
            power: { kind: 'x' },
            toughness: 0,
            duration: 'untilEndOfTurn',
          },
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Herald of Two Banners',
    manaCost: ['W'],
    types: ['creature'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 6,
    toughness: 6,
    oracleText:
      'As it enters, each player chooses red or blue. Creatures of red players get +3/+0; of blue players, +0/+3.',
    abilities: [
      {
        kind: 'replacement',
        replacement: { kind: 'asEntersChoose', what: 'eachPlayerOption', options: ['red', 'blue'] },
      },
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          subject: { kind: 'filter', filter: { types: ['creature'], controllerChose: 'red' } },
          power: 3,
          toughness: 0,
        },
      },
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          subject: { kind: 'filter', filter: { types: ['creature'], controllerChose: 'blue' } },
          power: 0,
          toughness: 3,
        },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Banner Summons',
    manaCost: ['W'],
    types: ['sorcery'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Create a token that asks each player to choose red or blue as it enters.',
    spell: {
      effect: {
        kind: 'createToken',
        count: 1,
        token: {
          kind: 'custom',
          definition: {
            ...DRAGON,
            abilities: [
              {
                kind: 'replacement',
                replacement: {
                  kind: 'asEntersChoose',
                  what: 'eachPlayerOption',
                  options: ['red', 'blue'],
                },
              },
            ],
          },
        },
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Contested Field',
    manaCost: null,
    colors: [],
    colorIdentity: [],
    types: ['land'],
    oracleText: 'As it enters, each player chooses red or blue.',
    abilities: [
      {
        kind: 'replacement',
        replacement: { kind: 'asEntersChoose', what: 'eachPlayerOption', options: ['red', 'blue'] },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Gift of Wings',
    manaCost: ['R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'Each player other than target player creates a token.',
    spell: {
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'createToken',
        token: { kind: 'custom', definition: DRAGON },
        count: 1,
        controller: { kind: 'eachPlayerExcept', except: { kind: 'target', id: 't1' } },
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Overheating Whelp',
    manaCost: ['2', 'R', 'R'],
    types: ['creature'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 3,
    oracleText:
      '{R}: +1/+0 until end of turn. Fourth activation this turn or later: sacrifice it at the next end step.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['R'] }],
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'modifyPt',
              objects: { kind: 'this' },
              power: 1,
              toughness: 0,
              duration: 'untilEndOfTurn',
            },
            {
              kind: 'conditional',
              condition: { kind: 'abilityActivatedTimes', atLeast: 4 },
              effect: {
                kind: 'delayedTrigger',
                at: { step: 'endStep', whose: 'each' },
                effect: { kind: 'sacrifice', objects: { kind: 'this' } },
              },
            },
          ],
        },
      },
    ],
  }),
];
