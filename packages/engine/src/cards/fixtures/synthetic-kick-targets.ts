/**
 * SYNTHETIC CARDS FOR THE TARGET COUNT OF THE KICKS (Arm for Battle deck, group G2). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of "Choose any target, then choose another target for each time this spell was kicked" (the target slot `countKicks`, one target plus one for each
 * time a Multikicker cost was paid, CR 702.33c, 601.2b-c): with an {X} of its own, as the spell it is shaped on has, and without one. Names start with "SYNTHETIC "; oracleId is
 * null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { TargetSpec } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const X = { kind: 'x' } as const;
const T1 = { kind: 'target', id: 't1' } as const;

/** "Choose any target, then choose another target for each time this spell was kicked." */
const KICK_TARGETS: TargetSpec = { id: 't1', what: { kind: 'anyTarget' }, countKicks: true };

const MULTIKICKER = {
  kind: 'keyword',
  keyword: { kind: 'multikicker', cost: [{ kind: 'mana', symbols: ['1'] }] },
} as const;

export const SYNTHETIC_KICK_TARGETS_LIST: readonly CardDefinition[] = [
  // The shape of Comet Storm: X damage to each of one target and one more for each kick.
  singleFace({
    name: 'SYNTHETIC Kicked Storm',
    manaCost: ['X', 'R', 'R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'Multikicker {1}. Choose any target, then choose another target for each time this spell was kicked. Deals X damage to each of them.',
    abilities: [MULTIKICKER],
    spell: {
      x: true,
      targets: [KICK_TARGETS],
      effect: { kind: 'dealDamage', amount: X, to: T1 },
    },
  }),
  // The same with no X: 2 damage to each of them (a plain cost, so the kicks alone decide how many targets).
  singleFace({
    name: 'SYNTHETIC Kicked Volley',
    manaCost: ['R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'Multikicker {1}. Choose any target, then choose another target for each time this spell was kicked. Deals 2 damage to each of them.',
    abilities: [MULTIKICKER],
    spell: {
      targets: [KICK_TARGETS],
      effect: { kind: 'dealDamage', amount: 2, to: T1 },
    },
  }),
  // The same with creatures only: it cannot be cast with no creature to aim at, and the kicks are limited by the creatures there are.
  singleFace({
    name: 'SYNTHETIC Kicked Snare',
    manaCost: ['R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'Multikicker {1}. Choose target creature, then choose another target creature for each time this spell was kicked. Deals 2 damage to each of them.',
    abilities: [MULTIKICKER],
    spell: {
      targets: [
        { id: 't1', what: { kind: 'object', filter: { types: ['creature'] } }, countKicks: true },
      ],
      effect: { kind: 'dealDamage', amount: 2, to: T1 },
    },
  }),
];
