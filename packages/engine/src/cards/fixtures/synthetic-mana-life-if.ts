/**
 * SYNTHETIC CARDS FOR A MANA ABILITY WHOSE LIFE GAIN DEPENDS ON WHAT YOU CONTROL. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of a `conditional` extra effect of a mana ability (CR 605.1a, 608.2c): "{T}: Add one mana of any color. If you control a God, a Demigod, or a legendary
 * enchantment, you gain 1 life." and the permanents that make it true or not. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not
 * Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_MANA_LIFE_IF_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Pantheon Stone',
    manaCost: ['3'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{T}: Add one mana of any color. If you control a God, a Demigod, or a legendary enchantment, you gain 1 life.',
    abilities: [
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }],
        production: { kind: 'anyColor' },
        also: [
          {
            kind: 'conditional',
            condition: {
              kind: 'or',
              terms: [
                { kind: 'controlsAtLeast', filter: { subtypes: ['God'] }, count: 1 },
                { kind: 'controlsAtLeast', filter: { subtypes: ['Demigod'] }, count: 1 },
                {
                  kind: 'controlsAtLeast',
                  filter: { types: ['enchantment'], supertypes: ['legendary'] },
                  count: 1,
                },
              ],
            },
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
          },
        ],
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Lesser God',
    manaCost: ['1', 'W'],
    types: ['enchantment', 'creature'],
    subtypes: ['God'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  }),
  singleFace({
    name: 'SYNTHETIC Demigod Scout',
    manaCost: ['1', 'W'],
    types: ['enchantment', 'creature'],
    subtypes: ['Demigod'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  }),
  singleFace({
    name: 'SYNTHETIC Legendary Shrine',
    manaCost: ['2'],
    supertypes: ['legendary'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities: [],
  }),
  singleFace({
    name: 'SYNTHETIC Plain Enchantment',
    manaCost: ['2'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities: [],
  }),
];
