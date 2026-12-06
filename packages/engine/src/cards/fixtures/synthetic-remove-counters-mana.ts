/**
 * SYNTHETIC CARDS FOR A MANA ABILITY THAT REMOVES ANY NUMBER OF COUNTERS FROM ITS PERMANENT. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Mage-Ring Network work (Eldrazi Unbound deck, issue 130): "{T}, Remove any number of storage counters from this land: Add {C} for each storage
 * counter removed this way." (a mana ability whose cost is a `removeCountersAnyNumber` and whose production is `perCounterRemoved`), the same on an artifact that makes {G}, and
 * spells to pay with the mana. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a
 * real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_REMOVE_COUNTERS_MANA_LIST: readonly CardDefinition[] = [
  // "{T}: Add {C}. {T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way."
  singleFace({
    name: 'SYNTHETIC Storage Ring',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{T}: Add {C}. {T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way.',
    abilities: [
      { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['C'] } },
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'removeCountersAnyNumber', counter: 'storage' }],
        production: { kind: 'perCounterRemoved', mana: 'C', counter: 'storage' },
      },
    ],
  }),
  // "{T}, Remove any number of charge counters from this artifact: Add {G} for each charge counter removed this way." (only this ability: no plain tap to prefer)
  singleFace({
    name: 'SYNTHETIC Charge Vault',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: ['G'],
    oracleText:
      '{T}, Remove any number of charge counters from this artifact: Add {G} for each charge counter removed this way.',
    abilities: [
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'removeCountersAnyNumber', counter: 'charge' }],
        production: { kind: 'perCounterRemoved', mana: 'G', counter: 'charge' },
      },
    ],
  }),
  // "{1}, Remove X storage counters from this artifact: Add X mana in any combination of {B} and/or {R}." (a combination of two colors, one mana for each counter removed)
  singleFace({
    name: 'SYNTHETIC Slag Pile',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: ['B', 'R'],
    oracleText:
      '{1}, Remove X storage counters from this artifact: Add X mana in any combination of {B} and/or {R}.',
    abilities: [
      {
        kind: 'mana',
        cost: [
          { kind: 'mana', symbols: ['1'] },
          { kind: 'removeCountersAnyNumber', counter: 'storage' },
        ],
        production: {
          kind: 'perCounterRemovedCombination',
          colors: ['B', 'R'],
          counter: 'storage',
        },
      },
    ],
  }),
  // "You gain 2 life." for {4}: a spell that colorless mana pays
  singleFace({
    name: 'SYNTHETIC Heavy Tonic',
    manaCost: ['4'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'You gain 2 life.',
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 2 } },
  }),
  // "You gain 2 life." for {2}: a smaller spell, to see that the planner takes no more counters than it needs
  singleFace({
    name: 'SYNTHETIC Light Tonic',
    manaCost: ['2'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'You gain 2 life.',
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 2 } },
  }),
];
