/**
 * SYNTHETIC CARDS FOR LANDS THAT MAKE MORE MANA WHILE THEIR CONTROLLER CONTROLS OTHER LANDS OF NAMED KINDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Urza's lands (`ManaAbility.instead` with an `and` of two `controlsAtLeast` of land types, CR 205.3i, 605.3b). Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Ability, Condition, ManaProduction } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const KINDS = ['Mine', 'Power-Plant', 'Tower'] as const;

function owns(kind: string): Condition {
  return { kind: 'controlsAtLeast', filter: { subtypes: ['Urza’s', kind] }, count: 1 };
}

function land(name: string, kind: string, others: readonly string[], more: ManaProduction) {
  const ability: Ability = {
    kind: 'mana',
    cost: [{ kind: 'tap' }],
    production: { kind: 'fixed', mana: ['C'] },
    instead: { condition: { kind: 'and', terms: others.map(owns) }, production: more },
  };
  return singleFace({
    name,
    manaCost: null,
    types: ['land'],
    subtypes: ['Urza’s', kind],
    colors: [],
    colorIdentity: [],
    oracleText: `{T}: Add {C}. If you control ${others.join(' and ')}, add more {C} instead.`,
    abilities: [ability],
  });
}

export const SYNTHETIC_URZA_LANDS_LIST: readonly CardDefinition[] = [
  ...KINDS.map((kind) => {
    const others = KINDS.filter((k) => k !== kind);
    const n = kind === 'Tower' ? 3 : 2;
    const more: ManaProduction = { kind: 'fixed', mana: Array.from({ length: n }, () => 'C') };
    return land(`SYNTHETIC Urza's ${kind}`, kind, others, more);
  }),
  // A land with every one of the three kinds, as a land with every land type is.
  singleFace({
    name: 'SYNTHETIC Every-Kind Land',
    manaCost: null,
    types: ['land'],
    subtypes: ['Urza’s', 'Mine', 'Power-Plant', 'Tower'],
    colors: [],
    colorIdentity: [],
    oracleText: '{T}: Add {C}.',
    abilities: [
      { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['C'] } },
    ],
  }),
];
