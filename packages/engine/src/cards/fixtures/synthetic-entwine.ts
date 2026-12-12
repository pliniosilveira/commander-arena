/**
 * SYNTHETIC CARDS FOR ENTWINE (CR 702.42). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of Entwine: a "choose one" sorcery with Entwine {2}, one mode aimed at a player and one at nobody, and a three-mode "choose one" instant
 * with Entwine {1}, to show that entwining takes every mode. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { SpellMode } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const draw: SpellMode = {
  text: 'Target player draws a card.',
  targets: [{ id: 'who', what: { kind: 'player', filter: 'any' } }],
  effect: { kind: 'draw', player: { kind: 'target', id: 'who' }, count: 1 },
};
const gain: SpellMode = {
  text: 'You gain 3 life.',
  effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
};
const lose: SpellMode = {
  text: 'You lose 1 life.',
  effect: { kind: 'loseLife', player: { kind: 'you' }, amount: 1 },
};

export const SYNTHETIC_ENTWINE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Entwined Charm',
    manaCost: ['R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'Choose one — • Target player draws a card. • You gain 3 life. Entwine {2}',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'entwine', cost: [{ kind: 'mana', symbols: ['2'] }] } },
    ],
    spell: { chooseModes: { min: 1, max: 1 }, modes: [draw, gain] },
  }),
  singleFace({
    name: 'SYNTHETIC Entwined Triple',
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'Choose one — • Target player draws a card. • You gain 3 life. • You lose 1 life. Entwine {1}',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'entwine', cost: [{ kind: 'mana', symbols: ['1'] }] } },
    ],
    spell: { chooseModes: { min: 1, max: 1 }, modes: [draw, gain, lose] },
  }),
];
