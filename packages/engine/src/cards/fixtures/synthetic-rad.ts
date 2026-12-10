/**
 * SYNTHETIC CARDS FOR RAD COUNTERS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `gainRad`, `removeAllRadCounters` and the inherent triggered ability of rad counters (CR 122.1i, 728.1): a sorcery that gives a player rad
 * counters, one that takes them all away, one that doubles a player's counters, and an artifact (a nonland card) to fill libraries with. Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const anyPlayer = [{ id: 't1', what: { kind: 'player', filter: 'any' } }] as const;

export const SYNTHETIC_RAD_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Rad Dose',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Target player gets three rad counters.',
    spell: {
      targets: anyPlayer,
      effect: { kind: 'gainRad', player: { kind: 'target', id: 't1' }, amount: 3 },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Rad Wash',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Target player loses all rad counters.',
    spell: {
      targets: anyPlayer,
      effect: { kind: 'removeAllRadCounters', player: { kind: 'target', id: 't1' } },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Rad Doubler',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Double the number of each kind of counter you have.',
    spell: { effect: { kind: 'doublePlayerCounters', player: { kind: 'you' } } },
  }),
  singleFace({
    name: 'SYNTHETIC Rad Filler',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
  }),
];
