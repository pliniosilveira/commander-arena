/**
 * SYNTHETIC CARDS FOR THE OPTIONAL DRAW REPLACEMENTS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `drawRevealUntil` ("If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a
 * card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order.") with dredge and with the
 * mandatory draw replacements (`drawRedirect`). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the
 * definition of a real card.
 */
import type { Ability } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const enchantment = (name: string, words: string, ability: Ability): CardDefinition =>
  singleFace({
    name,
    manaCost: ['2', 'G', 'G'],
    types: ['enchantment'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: words,
    abilities: [ability],
  });

export const SYNTHETIC_DRAW_REVEAL_LIST: readonly CardDefinition[] = [
  // "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. ..."
  enchantment(
    'SYNTHETIC Open Hand',
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in any order.',
    { kind: 'replacement', replacement: { kind: 'drawRevealUntil' } },
  ),
  // "... Put that card into your hand and put all other cards revealed this way on the bottom of your library in a random order." (the order is the seeded generator's, nobody is asked)
  enchantment(
    'SYNTHETIC Open Dice',
    'If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in a random order.',
    { kind: 'replacement', replacement: { kind: 'drawRevealUntil', bottom: 'random' } },
  ),
  // "If an opponent would draw a card except the first one they draw in each of their draw steps, instead that player skips that draw and you draw a card."
  enchantment(
    'SYNTHETIC Draw Thief',
    'If an opponent would draw a card except the first one they draw in each of their draw steps, instead that player skips that draw and you draw a card.',
    { kind: 'replacement', replacement: { kind: 'drawRedirect', exceptFirstInDrawStep: true } },
  ),
  // "Dredge 2" on a card that can lie in a graveyard.
  singleFace({
    name: 'SYNTHETIC Deep Memory',
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Spirit'],
    power: 1,
    toughness: 1,
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'Dredge 2',
    abilities: [{ kind: 'keyword', keyword: { kind: 'dredge', count: 2 } }],
  }),
];
