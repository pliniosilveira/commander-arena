/**
 * SYNTHETIC MORPH-SACRIFICE CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of a morph cost that is not mana and of an Aura with morph (CR 702.37a, 702.37e, 118.3, 701.21a, 303.4f): "Morph—Sacrifice another creature." and "As this Aura
 * is turned face up, you may attach it to a creature." Names start with "SYNTHETIC ", oracleId is null, and the text describes what the AST does; none of this is Oracle text.
 *
 * - "SYNTHETIC Morph Gift": an Aura, "Enchant creature. Enchanted creature has deathtouch and indestructible. Morph—Sacrifice another creature. As this Aura is turned face up, you may
 *   attach it to a creature."
 * - "SYNTHETIC Morph Gift Hexer": a 2/2 with hexproof (an Aura may be attached to it: nothing targets).
 * - "SYNTHETIC Morph Gift Shade": a 2/2 with protection from black (a black Aura can't be attached to it).
 */
import type { Ability } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const ATTACHED = { kind: 'attached', types: ['creature'] } as const;
const CREATURE = { types: ['creature'] } as const;
const grant = (kind: 'deathtouch' | 'indestructible'): Ability => ({
  kind: 'static',
  static: { kind: 'grantKeyword', subject: ATTACHED, keyword: { kind } },
});

export const SYNTHETIC_MORPH_SACRIFICE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Morph Gift',
    manaCost: ['4', 'B'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'Enchant creature\nEnchanted creature has deathtouch and indestructible.\nMorph—Sacrifice another creature.\nAs this Aura is turned face up, you may attach it to a creature.',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'enchant', filter: CREATURE } },
      grant('deathtouch'),
      grant('indestructible'),
      { kind: 'replacement', replacement: { kind: 'asTurnedFaceUpAttach', filter: CREATURE } },
    ],
    alternativeCosts: [
      {
        kind: 'morph',
        cost: [{ kind: 'mana', symbols: ['0'] }],
        turnUpSacrifice: { types: ['creature'], other: true },
      },
    ],
  }),
  singleFace({
    name: 'SYNTHETIC Morph Gift Hexer',
    manaCost: ['1', 'U'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 2,
    oracleText: 'Hexproof',
    abilities: [{ kind: 'keyword', keyword: { kind: 'hexproof' } }],
  }),
  singleFace({
    name: 'SYNTHETIC Morph Gift Shade',
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Knight'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: 'Protection from black',
    abilities: [{ kind: 'keyword', keyword: { kind: 'protection', from: 'color', colors: ['B'] } }],
  }),
];
