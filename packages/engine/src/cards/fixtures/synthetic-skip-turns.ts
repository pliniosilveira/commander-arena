/**
 * SYNTHETIC SKIPPED TURN CARDS. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of skipped turns (CR 614.10): "You skip your next two turns", "You skip your next turn" and "Target player skips their next turn". Names start with
 * "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { TargetSpec } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const YOU = { kind: 'you' } as const;
const ANY_PLAYER: TargetSpec = { id: 't1', what: { kind: 'player', filter: 'any' } };

export const SYNTHETIC_SKIP_TURNS_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Long Nap',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'You skip your next two turns.',
    spell: { effect: { kind: 'skipTurns', player: YOU, count: 2 } },
  }),
  singleFace({
    name: 'SYNTHETIC Short Nap',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'You skip your next turn.',
    spell: { effect: { kind: 'skipTurns', player: YOU } },
  }),
  singleFace({
    name: 'SYNTHETIC Stalled Hour',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Target player skips their next turn.',
    spell: {
      targets: [ANY_PLAYER],
      effect: { kind: 'skipTurns', player: { kind: 'target', id: 't1' } },
    },
  }),
];
