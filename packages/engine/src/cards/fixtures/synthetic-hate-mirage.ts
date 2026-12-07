/**
 * SYNTHETIC CARDS FOR A SPELL THAT COPIES UP TO TWO OF THE OPPONENTS' CREATURES FOR A TURN. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of Hate Mirage (issue 156): "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of that creature.
 * Those tokens gain haste. Exile them at the beginning of the next end step." (`createCopies` of a target slot of up to two, `grantKeyword` and a delayed `exile` of `moved`, CR 707.2,
 * 111.4, 603.7c). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card
 * (the real one is read from the golden corpus by the grammar, and has the same ability).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const T1 = { kind: 'target', id: 't1' } as const;
const MOVED = { kind: 'moved' } as const;

export const SYNTHETIC_HATE_MIRAGE_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Mirage Spell',
    manaCost: ['3', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      "Choose up to two target creatures you don't control. For each of those creatures, create a token that's a copy of that creature. Those tokens gain haste. Exile them at the beginning of the next end step.",
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
          },
          min: 0,
          max: 2,
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'createCopies', objects: T1 },
          {
            kind: 'grantKeyword',
            objects: MOVED,
            keyword: { kind: 'haste' },
            duration: 'permanent',
          },
          {
            kind: 'delayedTrigger',
            at: { step: 'endStep', whose: 'each' },
            effect: { kind: 'exile', objects: MOVED },
          },
        ],
      },
    },
  }),
];
