/**
 * SYNTHETIC SPLIT CARDS WITH FUSE. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of Fuse (CR 702.102): SYNTHETIC Leap // Kick has the shape of a real fused card (each half's text is its own, and both halves name their first target `t1`):
 * Leap {1}{U} instant "Put a flying counter on target creature you control. Until end of turn, it has base power and toughness 5/5."; Kick {1}{R} instant "Target creature you control
 * deals damage equal to its power to target creature an opponent controls." SYNTHETIC Nudge // Shove is two sorcery halves with Fuse and no target: "Draw a card." and
 * "Each opponent loses 2 life." Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text and neither is the definition of a real card.
 */
import type { Ability, TargetSpec } from '../../ast/types';
import type { CardDefinition, CardFace } from '../definition';

const FUSE: Ability = { kind: 'keyword', keyword: { kind: 'fuse' } };
const FUSE_LINE = '\nFuse (You may cast one or both halves of this card from your hand.)';

const yourCreature = (id: string): TargetSpec => ({
  id,
  what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'], controller: 'you' } },
});
const theirCreature = (id: string): TargetSpec => ({
  id,
  what: {
    kind: 'object',
    filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
  },
});

const half = (
  face: Omit<
    CardFace,
    'supertypes' | 'subtypes' | 'power' | 'toughness' | 'loyalty' | 'defense' | 'abilities'
  >,
): CardFace => ({
  supertypes: [],
  subtypes: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  abilities: [FUSE],
  ...face,
});

const leap = half({
  name: 'Leap',
  manaCost: ['1', 'U'],
  types: ['instant'],
  colors: ['U'],
  oracleText: `Put a flying counter on target creature you control. Until end of turn, it has base power and toughness 5/5.${FUSE_LINE}`,
  spell: {
    targets: [yourCreature('t1')],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'addCounters', objects: { kind: 'target', id: 't1' }, counter: 'flying', count: 1 },
        {
          kind: 'setPt',
          objects: { kind: 'target', id: 't1' },
          power: 5,
          toughness: 5,
          duration: 'untilEndOfTurn',
        },
      ],
    },
  },
});

const kick = half({
  name: 'Kick',
  manaCost: ['1', 'R'],
  types: ['instant'],
  colors: ['R'],
  oracleText: `Target creature you control deals damage equal to its power to target creature an opponent controls.${FUSE_LINE}`,
  spell: {
    targets: [yourCreature('t1'), theirCreature('t2')],
    effect: {
      kind: 'dealDamage',
      amount: { kind: 'powerOf', of: { kind: 'target', id: 't1' } },
      from: { kind: 'target', id: 't1' },
      to: { kind: 'target', id: 't2' },
    },
  },
});

const nudge = half({
  name: 'Nudge',
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  oracleText: `Draw a card.${FUSE_LINE}`,
  spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
});

const shove = half({
  name: 'Shove',
  manaCost: ['1', 'B'],
  types: ['sorcery'],
  colors: ['B'],
  oracleText: `Each opponent loses 2 life.${FUSE_LINE}`,
  spell: { effect: { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: 2 } },
});

const fused = (left: CardFace, right: CardFace): CardDefinition => ({
  oracleId: null,
  name: `SYNTHETIC ${left.name} // ${right.name}`,
  layout: 'split',
  faces: [left, right],
  colorIdentity: [...left.colors, ...right.colors],
  support: 'supported',
});

export const SYNTHETIC_FUSE_LIST: readonly CardDefinition[] = [
  fused(leap, kick),
  fused(nudge, shove),
];
