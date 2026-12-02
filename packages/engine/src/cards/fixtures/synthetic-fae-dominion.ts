/**
 * SYNTHETIC CARDS FOR THE FAE DOMINION DECK (issue 138). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what the real cards of the deck need from the engine, written out by hand (the cards package checks that the grammar lowers the real Oracle text to these
 * same nodes): an instant that counters a target spell unless its controller pays {2} plus an additional {1} for each Faerie the caster controls. Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Effect, TargetSpec } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

/** "Counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control." */
export const STUTTER_TARGETS: readonly TargetSpec[] = [
  { id: 't1', what: { kind: 'object', filter: { zone: 'stack', stackKind: 'spell' } } },
];
export const STUTTER_EFFECT: Effect = {
  kind: 'counterUnlessPays',
  objects: { kind: 'target', id: 't1' },
  cost: [{ kind: 'mana', symbols: ['2'] }],
  genericAmount: { kind: 'countOf', filter: { subtypes: ['Faerie'], controller: 'you' } },
};

export const SYNTHETIC_FAE_DOMINION_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Faerie Stutter',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control.',
    spell: { targets: STUTTER_TARGETS, effect: STUTTER_EFFECT },
  }),
  singleFace({
    name: 'SYNTHETIC Faerie Pixie',
    manaCost: ['U'],
    types: ['creature'],
    subtypes: ['Faerie'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText: '',
  }),
];
