/**
 * SYNTHETIC CARD FOR A BONUS TO DEVOTION. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of the static `devotionBonus` (CR 700.5): "Your devotion to each color and each combination of colors is increased by one." Its name starts with
 * "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and it is not the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_DEVOTION_BONUS_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Devotion Altar',
    manaCost: ['3'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Your devotion to each color and each combination of colors is increased by one.',
    abilities: [{ kind: 'static', static: { kind: 'devotionBonus', amount: 1 } }],
  }),
];
