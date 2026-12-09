/**
 * SYNTHETIC CARDS FOR THE SPLIT DRAW AND THE CHOICE OF TOKENS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Raining Cats and Dogs deck, group 3: "If an opponent would draw two or more cards, instead you and that player each draw a card" (`drawSplit`) and
 * "If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance"
 * (`tokensInstead` in `either` mode). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the
 * definition of a real card.
 */
import type { Ability, Effect, TokenSpec } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const token = (
  name: string,
  power: number,
  toughness: number,
  keyword: 'haste' | 'vigilance',
): Extract<TokenSpec, { kind: 'custom' }> => ({
  kind: 'custom',
  definition: {
    name,
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: [name],
    colors: ['G'],
    power,
    toughness,
    loyalty: null,
    defense: null,
    oracleText: '',
    abilities: [{ kind: 'keyword', keyword: { kind: keyword } }],
  },
});

const CAT_OR_DOG: Ability = {
  kind: 'replacement',
  replacement: {
    kind: 'tokensInstead',
    what: { token: true },
    mode: 'either',
    tokens: [token('Cat', 2, 2, 'haste'), token('Dog', 3, 1, 'vigilance')],
  },
};

const enchantment = (name: string, words: string, ability: Ability): CardDefinition =>
  singleFace({
    name,
    manaCost: ['2', 'G'],
    types: ['enchantment'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: words,
    abilities: [ability],
  });

const instant = (name: string, words: string, effect: Effect): CardDefinition =>
  singleFace({
    name,
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: words,
    spell: { effect },
  });

export const SYNTHETIC_CATS_DOGS_G3_LIST: readonly CardDefinition[] = [
  enchantment(
    'SYNTHETIC Split Collector',
    'If an opponent would draw two or more cards, instead you and that player each draw a card.',
    { kind: 'replacement', replacement: { kind: 'drawSplit' } },
  ),
  enchantment(
    'SYNTHETIC Split Collector Twin',
    'If an opponent would draw two or more cards, instead you and that player each draw a card.',
    { kind: 'replacement', replacement: { kind: 'drawSplit' } },
  ),
  enchantment(
    'SYNTHETIC Cat or Dog',
    'If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
    CAT_OR_DOG,
  ),
  enchantment(
    'SYNTHETIC Cat or Dog Twin',
    'If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance.',
    CAT_OR_DOG,
  ),
  instant('SYNTHETIC Triple Draw', 'Draw three cards.', {
    kind: 'draw',
    player: { kind: 'you' },
    count: 3,
  }),
  instant('SYNTHETIC Double Draw', 'Draw two cards.', {
    kind: 'draw',
    player: { kind: 'you' },
    count: 2,
  }),
];
