/**
 * SYNTHETIC CARD FOR "RETURN THAT CREATURE TO ITS OWNER'S HAND UNLESS ITS CONTROLLER HAS YOU DRAW A CARD". NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of the `returnUnlessDraw` effect (Arcane Maelstrom group G9): an instant with the slot that takes at most one target creature for each opponent
 * (`TargetSpec.onePerOpponent`) and the effect on it. Its name starts with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_RETURN_UNLESS_DRAW_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Decoy Trick',
    manaCost: ['2', 'U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'For each opponent, choose up to one target creature that player controls, then return that creature to its owner’s hand unless its controller has you draw a card.',
    spell: {
      targets: [
        {
          id: 't1',
          onePerOpponent: true,
          what: { kind: 'object', filter: { types: ['creature'], controller: 'opponent' } },
        },
      ],
      effect: { kind: 'returnUnlessDraw', objects: { kind: 'target', id: 't1' } },
    },
  }),
];
