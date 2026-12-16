/**
 * SYNTHETIC CARDS FOR "SEARCH YOUR LIBRARY FOR A CARD AND CAST IT WITHOUT PAYING ITS MANA COST" (ARM FOR BATTLE, GROUP 8). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the search destination `cast` (CR 701.23, 608.2g, 118.9): a sorcery and an artifact whose ability search the controller's library for a red or
 * white instant card with mana value 4 or less, cast it without paying its mana cost as the effect resolves, then shuffle; and the instants the tests put in the library
 * (a white one, a red-white one, one with an {X} in its cost, one too expensive). Each has the wording of a real card with the name replaced. Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { ObjectFilter, TargetSpec } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;
const T1 = { kind: 'target', id: 't1' } as const;
const ANY_TARGET: TargetSpec = { id: 't1', what: { kind: 'anyTarget' } };

/** "a red or white instant card with mana value 4 or less": a card of either color (CR 105.1: red, white, or both). */
const RED_OR_WHITE_INSTANT: ObjectFilter = {
  types: ['instant'],
  manaValue: { cmp: 'atMost', value: 4 },
  anyOf: [{ colors: ['R'] }, { colors: ['W'] }],
};

const SEARCH_AND_CAST = {
  kind: 'search',
  player: YOU,
  filter: RED_OR_WHITE_INSTANT,
  max: 1,
  destinations: [{ zone: 'cast', count: 1 }],
  reveal: false,
  shuffle: true,
} as const;

export const SYNTHETIC_SEARCH_CAST_LIST: readonly CardDefinition[] = [
  // "Search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle."
  singleFace({
    name: 'SYNTHETIC Free Tutor',
    manaCost: ['R', 'W'],
    types: ['sorcery'],
    colors: ['W', 'R'],
    colorIdentity: ['W', 'R'],
    oracleText:
      'Search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle.',
    spell: { effect: SEARCH_AND_CAST },
  }),
  // "{R}{W}: Search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle." (an ability)
  singleFace({
    name: 'SYNTHETIC Tutor Blade',
    manaCost: ['3'],
    types: ['artifact'],
    subtypes: ['Equipment'],
    colors: [],
    colorIdentity: ['W', 'R'],
    oracleText:
      '{R}{W}: Search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['R', 'W'] }],
        // As the grammar reads the text: the shuffle is a sentence of its own after the search.
        effect: {
          kind: 'sequence',
          effects: [
            { ...SEARCH_AND_CAST, shuffle: false },
            { kind: 'shuffle', player: YOU },
          ],
        },
      },
    ],
  }),
  // "You gain 4 life." (white, mana value 2)
  singleFace({
    name: 'SYNTHETIC White Ward',
    manaCost: ['1', 'W'],
    types: ['instant'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'You gain 4 life.',
    spell: { effect: { kind: 'gainLife', player: YOU, amount: 4 } },
  }),
  // "You gain 6 life." (red and white, mana value 2): a card of both colors is a red card and a white card
  singleFace({
    name: 'SYNTHETIC Boros Ward',
    manaCost: ['R', 'W'],
    types: ['instant'],
    colors: ['W', 'R'],
    colorIdentity: ['W', 'R'],
    oracleText: 'You gain 6 life.',
    spell: { effect: { kind: 'gainLife', player: YOU, amount: 6 } },
  }),
  // "You gain 9 life." (red, mana value 5: too expensive)
  singleFace({
    name: 'SYNTHETIC Costly Red Ward',
    manaCost: ['4', 'R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'You gain 9 life.',
    spell: { effect: { kind: 'gainLife', player: YOU, amount: 9 } },
  }),
  // "Draw two cards." (red sorcery: not an instant)
  singleFace({
    name: 'SYNTHETIC Red Study',
    manaCost: ['1', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'Draw two cards.',
    spell: { effect: { kind: 'draw', player: YOU, count: 2 } },
  }),
  // "~ deals X damage to any target." ({X}{R}: mana value 1 in the library, X is 0 when it is cast without paying)
  singleFace({
    name: 'SYNTHETIC Red Fireball',
    manaCost: ['X', 'R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'SYNTHETIC Red Fireball deals X damage to any target.',
    spell: {
      x: true,
      targets: [ANY_TARGET],
      effect: { kind: 'dealDamage', amount: { kind: 'x' }, to: T1 },
    },
  }),
  // "You gain 3 life." (black: neither red nor white)
  singleFace({
    name: 'SYNTHETIC Black Ward',
    manaCost: ['1', 'B'],
    types: ['instant'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'You gain 3 life.',
    spell: { effect: { kind: 'gainLife', player: YOU, amount: 3 } },
  }),
];
