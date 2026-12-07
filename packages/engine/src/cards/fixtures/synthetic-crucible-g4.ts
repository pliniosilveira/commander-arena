/**
 * SYNTHETIC CARDS FOR A MANA ABILITY THAT REMOVES X COUNTERS FOR X MANA IN ANY COMBINATION OF COLORS, AND FOR MANA THAT STAYS UNTIL END OF TURN AFTER A TRIGGER. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Crucible of the Spirit Dragon and Klauth, Unrivaled Ancient work (Draconic Rage deck, group 4): "{T}, Remove X storage counters from this land: Add X mana
 * in any combination of colors. Spend this mana only to cast Dragon spells or activate abilities of Dragons." (a `removeCountersAnyNumber` cost with `anyCombinationRemoved`), and "Whenever
 * this creature attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of turn, you don't lose
 * this mana as steps and phases end." Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a
 * real card.
 */
import type { CardDefinition } from '../definition';
import { kw, singleFace } from './helpers';

export const SYNTHETIC_CRUCIBLE_G4_LIST: readonly CardDefinition[] = [
  // "{T}: Add {C}. {T}, Remove X storage counters from this land: Add X mana in any combination of colors. Spend this mana only to cast Dragon spells or activate abilities of Dragons."
  singleFace({
    name: 'SYNTHETIC Storage Crucible',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{T}: Add {C}. {T}, Remove X storage counters from this land: Add X mana in any combination of colors. Spend this mana only to cast Dragon spells or activate abilities of Dragons.',
    abilities: [
      { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['C'] } },
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'removeCountersAnyNumber', counter: 'storage' }],
        production: { kind: 'anyCombinationRemoved', counter: 'storage' },
        spendOnly: { subtypes: ['Dragon'], alsoAbilities: true },
      },
    ],
  }),
  // "Flying, haste. Whenever this creature attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells.
  //  Until end of turn, you don't lose this mana as steps and phases end."
  singleFace({
    name: 'SYNTHETIC Wyrm of Plenty',
    manaCost: ['5', 'R', 'G'],
    types: ['creature'],
    subtypes: ['Dragon'],
    colors: ['R', 'G'],
    colorIdentity: ['R', 'G'],
    power: 4,
    toughness: 4,
    oracleText:
      "Flying, haste. Whenever this creature attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of turn, you don't lose this mana as steps and phases end.",
    abilities: [
      kw('flying'),
      kw('haste'),
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { kind: 'this' } },
        effect: {
          kind: 'addManaCombination',
          colors: ['W', 'U', 'B', 'R', 'G'],
          amount: {
            kind: 'aggregate',
            how: 'total',
            stat: 'power',
            filter: { types: ['creature'], attacking: true },
          },
          spendOnly: { anySpell: true },
          staysUntilEndOfTurn: true,
        },
      },
    ],
  }),
  // "{1}, Remove X storage counters from this artifact: Add X mana in any combination of {B} and/or {R}." (Molten Slagheap's shape: a mana cost, no {T}, two colors)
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
        production: { kind: 'anyCombinationRemoved', counter: 'storage', colors: ['B', 'R'] },
      },
    ],
  }),
];
