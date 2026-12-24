/**
 * SYNTHETIC JOIN FORCES AND COUNTER TO LIBRARY CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `payTogether` (join forces) and of `counter` with `bottomInstead`. Names start with "SYNTHETIC "; oracleId is null. The text
 * describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const X = { kind: 'x' } as const;

export const SYNTHETIC_JOIN_FORCES_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Shared Study',
    manaCost: ['U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Join forces: each player may pay mana. Each player draws X cards, the total paid.',
    spell: {
      effect: {
        kind: 'payTogether',
        after: { kind: 'draw', player: { kind: 'eachPlayer' }, count: X },
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Shared Rot',
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'Join forces: each player may pay mana. Each player mills X cards, the total paid.',
    spell: {
      effect: {
        kind: 'payTogether',
        after: { kind: 'mill', player: { kind: 'eachPlayer' }, count: X },
      },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Crumple',
    manaCost: ['1', 'U', 'U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Counter target spell to the bottom of its library. Put this on the bottom.',
    spell: {
      targets: [
        { id: 't1', what: { kind: 'object', filter: { zone: 'stack', stackKind: 'spell' } } },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'counter', objects: { kind: 'target', id: 't1' }, bottomInstead: true },
          { kind: 'moveToZone', objects: { kind: 'thisSpell' }, to: 'library', position: 'bottom' },
        ],
      },
    },
  }),
];
