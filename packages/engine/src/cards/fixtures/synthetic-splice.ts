/**
 * SYNTHETIC SPLICE CARDS: SPLICE ONTO ARCANE (CR 702.47). NOT REAL MAGIC CARDS.
 *
 * Invented for the scenario tests of splice: Arcane host spells to splice onto (one with an additional discard cost), an instant that is not
 * Arcane, and splice cards whose text is a plain effect (mana, life, a card) with different splice costs. Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these copies a real card's definition.
 */
import type { Ability, Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;
const draw: Effect = { kind: 'draw', player: YOU, count: 1 };
const gain = (amount: number): Effect => ({ kind: 'gainLife', player: YOU, amount });
const splice = (...symbols: string[]): Ability => ({
  kind: 'keyword',
  keyword: { kind: 'splice', onto: 'Arcane', cost: [{ kind: 'mana', symbols }] },
});

export const SYNTHETIC_SPLICE_LIST: readonly CardDefinition[] = [
  // "Draw a card." (an Arcane instant to splice onto)
  singleFace({
    name: 'SYNTHETIC Arcane Draw',
    manaCost: ['U'],
    types: ['instant'],
    subtypes: ['Arcane'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Draw a card.',
    spell: { effect: draw },
  }),
  // "As an additional cost to cast this spell, discard a card. Draw a card."
  singleFace({
    name: 'SYNTHETIC Arcane Discard',
    manaCost: ['U'],
    types: ['instant'],
    subtypes: ['Arcane'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'As an additional cost to cast this spell, discard a card.\nDraw a card.',
    additionalCosts: [{ kind: 'discard', count: 1 }],
    spell: { effect: draw },
  }),
  // "Kicker {1}. Draw a card." (an Arcane instant with an optional cost, announced after the splice question)
  singleFace({
    name: 'SYNTHETIC Arcane Kicker',
    manaCost: ['U'],
    types: ['instant'],
    subtypes: ['Arcane'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Kicker {1}\nDraw a card.',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'kicker', cost: [{ kind: 'mana', symbols: ['1'] }] } },
    ],
    spell: { effect: draw },
  }),
  // "Draw a card." on an instant that is not Arcane.
  singleFace({
    name: 'SYNTHETIC Plain Draw',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Draw a card.',
    spell: { effect: draw },
  }),
  // "Add {R}{R}{R}. Splice onto Arcane {1}{R}" (the shape of a real splice card whose text is mana)
  singleFace({
    name: 'SYNTHETIC Splice Ritual',
    manaCost: ['1', 'R'],
    types: ['instant'],
    subtypes: ['Arcane'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'Add {R}{R}{R}.\nSplice onto Arcane {1}{R}',
    abilities: [splice('1', 'R')],
    spell: { effect: { kind: 'addMana', mana: { kind: 'fixed', mana: ['R', 'R', 'R'] } } },
  }),
  // "You gain 1 life. Splice onto Arcane {1}"
  singleFace({
    name: 'SYNTHETIC Splice Life',
    manaCost: ['W'],
    types: ['instant'],
    subtypes: ['Arcane'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'You gain 1 life.\nSplice onto Arcane {1}',
    abilities: [splice('1')],
    spell: { effect: gain(1) },
  }),
  // "Draw a card. Splice onto Arcane {U}"
  singleFace({
    name: 'SYNTHETIC Splice Study',
    manaCost: ['1', 'U'],
    types: ['instant'],
    subtypes: ['Arcane'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Draw a card.\nSplice onto Arcane {U}',
    abilities: [splice('U')],
    spell: { effect: draw },
  }),
];
