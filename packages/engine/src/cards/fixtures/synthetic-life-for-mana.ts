/**
 * SYNTHETIC CARDS FOR "FOR EACH {B} IN A COST, YOU MAY PAY 2 LIFE RATHER THAN PAY THAT MANA". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the `payLifeForColoredMana` static ability (CR 107.4f, 118.3, 119.4): the permanent that gives the permission, spells and abilities whose costs
 * have {B}, a hybrid {B/R} and {2/B} symbol, a generic cost, a morph cost with {B}, and a ward cost with {B}. Names start with "SYNTHETIC "; oracleId is null. The text describes
 * what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Ability, Cost } from '../../ast/types';
import type { Color } from '../../characteristics';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;

const mana = (...symbols: string[]): Cost => ({ kind: 'mana', symbols });

const bear = (
  name: string,
  cost: readonly string[],
  text: string,
  abilities: Ability[] = [],
  colors: readonly Color[] = ['B'],
) =>
  singleFace({
    name,
    manaCost: [...cost],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: [...colors],
    colorIdentity: [...colors],
    power: 2,
    toughness: 2,
    oracleText: text,
    abilities,
  });

export const SYNTHETIC_LIFE_FOR_MANA_LIST: readonly CardDefinition[] = [
  // "For each {B} in a cost, you may pay 2 life rather than pay that mana."
  bear(
    'SYNTHETIC Life Lord',
    ['1', 'B'],
    'For each {B} in a cost, you may pay 2 life rather than pay that mana.',
    [{ kind: 'static', static: { kind: 'payLifeForColoredMana', color: 'B' } }],
  ),
  // The same permission for {R}: the color is a parameter, not black alone.
  singleFace({
    name: 'SYNTHETIC Red Life Lord',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText: 'For each {R} in a cost, you may pay 2 life rather than pay that mana.',
    abilities: [{ kind: 'static', static: { kind: 'payLifeForColoredMana', color: 'R' } }],
  }),
  bear('SYNTHETIC Black Bear', ['B', 'B'], ''),
  bear('SYNTHETIC Cheap Black Bear', ['B'], ''),
  bear('SYNTHETIC Black Brute', ['2', 'B', 'B'], ''),
  bear('SYNTHETIC Hybrid Bear', ['B/R', 'B/R'], '', [], ['B', 'R']),
  bear('SYNTHETIC Monohybrid Bear', ['2/B', '2/B'], ''),
  // "{B}: Draw a card."
  bear('SYNTHETIC Black Scribe', ['1', 'B'], '{B}: Draw a card.', [
    {
      kind: 'activated',
      cost: [mana('B')],
      effect: { kind: 'draw', player: YOU, count: 1 },
    },
  ]),
  // "{2}: Draw a card."
  bear('SYNTHETIC Generic Scribe', ['1', 'B'], '{2}: Draw a card.', [
    {
      kind: 'activated',
      cost: [mana('2')],
      effect: { kind: 'draw', player: YOU, count: 1 },
    },
  ]),
  singleFace({
    name: 'SYNTHETIC Colorless Golem',
    manaCost: ['3'],
    types: ['artifact', 'creature'],
    subtypes: ['Golem'],
    colors: [],
    colorIdentity: [],
    power: 3,
    toughness: 3,
    oracleText: '',
  }),
  // "Morph {B}"
  singleFace({
    name: 'SYNTHETIC Black Morph',
    manaCost: ['3', 'B'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 4,
    toughness: 4,
    oracleText: 'Morph {B}',
    alternativeCosts: [{ kind: 'morph', cost: [mana('B')] }],
  }),
];
