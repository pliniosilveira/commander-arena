/**
 * SYNTHETIC CARDS FOR THE SACRIFICE COSTS OF A SPELL (deck support issue 1053). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what the real cards need from the engine, written out by hand (the cards package checks that the grammar lowers the real Oracle text to these same nodes): an
 * additional cost that sacrifices a count of creatures, and one whose spell reads whether the creature it sacrificed was legendary (last-known information, CR 608.2h).
 * Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_SACRIFICE_COST_COUNT_LIST: readonly CardDefinition[] = [
  // "As an additional cost to cast this spell, sacrifice two creatures. Draw three cards."
  singleFace({
    name: 'SYNTHETIC Double Offering',
    manaCost: ['1', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'As an additional cost to cast this spell, sacrifice two creatures.\nDraw three cards.',
    additionalCosts: [{ kind: 'sacrifice', what: { types: ['creature'] }, count: 2 }],
    spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 3 } },
  }),
  // "As an additional cost to cast this spell, sacrifice a creature. Draw two cards. If the sacrificed creature was legendary, draw three cards instead."
  singleFace({
    name: 'SYNTHETIC Legend Offering',
    manaCost: ['1', 'B'],
    types: ['instant'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'As an additional cost to cast this spell, sacrifice a creature.\nDraw two cards. If the sacrificed creature was legendary, draw three cards instead.',
    additionalCosts: [{ kind: 'sacrifice', what: { types: ['creature'] } }],
    spell: {
      effect: {
        kind: 'conditional',
        condition: { kind: 'sacrificedAsCostMatches', filter: { supertypes: ['legendary'] } },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 3 },
        else: { kind: 'draw', player: { kind: 'you' }, count: 2 },
      },
    },
  }),
];
