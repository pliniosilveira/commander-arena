/**
 * SYNTHETIC CARDS FOR BLITZ GIVEN BY A STATIC ABILITY. NOT REAL MAGIC CARDS.
 *
 * Invented for the scenario tests of the permanent that gives the creature spells its controller casts a blitz cost equal to their mana cost (`grantAlternativeCostToSpells` `blitz`, CR 702.152a,
 * 118.9) and the reduction of blitz costs by the times the commander was cast (`costReduction` with `forAlternative: 'blitz'`, CR 601.2f). Names start with "SYNTHETIC "; oracleId is null; the
 * text describes what the AST does, it is not Oracle text.
 */
import type { Ability, ObjectFilter } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

/** "Each creature spell you cast with mana value 4 or greater". */
const BIG_CREATURE_SPELLS: ObjectFilter = {
  controller: 'you',
  types: ['creature'],
  manaValue: { cmp: 'atLeast', value: 4 },
};

const GRANT: Ability = {
  kind: 'static',
  static: {
    kind: 'grantAlternativeCostToSpells',
    what: BIG_CREATURE_SPELLS,
    from: 'hand',
    alt: { kind: 'blitz', manaCost: true },
  },
};

/** "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game." */
const REDUCTION: Ability = {
  kind: 'static',
  static: {
    kind: 'costReduction',
    spells: { controller: 'you' },
    amount: { kind: 'commanderCasts' },
    forAlternative: 'blitz',
  },
};

const creature = (name: string, manaCost: readonly string[]): CardDefinition =>
  singleFace({
    name,
    manaCost,
    types: ['creature'],
    subtypes: ['Beast'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 3,
    toughness: 3,
    oracleText: '',
  });

export const SYNTHETIC_BLITZ_GRANT_LIST: readonly CardDefinition[] = [
  // The grant and the reduction of the real card, on one permanent.
  singleFace({
    name: 'SYNTHETIC Blitz Granter',
    supertypes: ['legendary'],
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Devil', 'Rogue'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      'Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost.\nBlitz costs you pay cost {1} less for each time you’ve cast your commander from the command zone this game.',
    abilities: [GRANT, REDUCTION],
  }),
  // Only the grant.
  singleFace({
    name: 'SYNTHETIC Blitz Grant Only',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Devil'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      'Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost.',
    abilities: [GRANT],
  }),
  creature('SYNTHETIC Granted Five', ['3', 'R', 'R']),
  creature('SYNTHETIC Granted Four', ['3', 'R']),
  creature('SYNTHETIC Granted Three', ['2', 'R']),
  // An {X} in the mana cost, and so in the blitz cost: mana value 4 in the hand ({X} is 0 there).
  creature('SYNTHETIC Granted Xerox', ['X', '3', 'R']),
  // A non-creature spell of mana value 5.
  singleFace({
    name: 'SYNTHETIC Granted Sorcery',
    manaCost: ['4', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'You gain 1 life.',
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
  }),
  // A creature of mana value 4 that prints a blitz cost of its own, {1}{R}.
  singleFace({
    name: 'SYNTHETIC Granted Printed',
    manaCost: ['3', 'R'],
    types: ['creature'],
    subtypes: ['Beast'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText: 'Blitz {1}{R}',
    alternativeCosts: [{ kind: 'blitz', cost: [{ kind: 'mana', symbols: ['1', 'R'] }] }],
  }),
  // A creature of mana value 4 that can copy itself: the token copy has none of what the blitz cost gave the permanent (CR 707.2).
  singleFace({
    name: 'SYNTHETIC Granted Cloner',
    manaCost: ['3', 'R'],
    types: ['creature'],
    subtypes: ['Shapeshifter'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText: "{1}: Create a token that's a copy of this creature.",
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['1'] }],
        effect: {
          kind: 'createToken',
          token: { kind: 'copyOf', object: { kind: 'this' } },
          count: 1,
        },
      },
    ],
  }),
  // A commander of mana value 4, with the cost of a creature spell.
  creature('SYNTHETIC Granted Commander', ['2', 'R', 'R']),
  // A modal double-faced card: a sorcery on the front, a creature of mana value 5 on the back.
  {
    oracleId: null,
    name: 'SYNTHETIC Granted Modal // SYNTHETIC Granted Modal Back',
    layout: 'modal_dfc',
    faces: [
      ...singleFace({
        name: 'SYNTHETIC Granted Modal',
        manaCost: ['1', 'R'],
        types: ['sorcery'],
        colors: ['R'],
        colorIdentity: ['R'],
        oracleText: 'You gain 1 life.',
        spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
      }).faces,
      ...creature('SYNTHETIC Granted Modal Back', ['3', 'R', 'R']).faces,
    ],
    colorIdentity: ['R'],
    support: 'supported',
  },
];
