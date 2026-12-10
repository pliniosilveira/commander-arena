/**
 * Awaken (CR 702.113a, 702.113b): "Awaken N—[cost]" means "You may pay [cost] rather than pay this spell's mana cost as you cast this spell" and "If this spell's awaken cost was paid, put N
 * +1/+1 counters on target land you control. That land becomes a 0/0 Elemental creature with haste. It's still a land." The alternative cost is the face's `alternativeCosts` entry; this
 * module is the spell ability, which the engine adds (as it adds the target slot of a mutating spell, `rules/mutate-target.ts`): the target slot, which exists only when the awaken cost
 * was paid (CR 702.113b), and the effect that runs after the rest of the spell's text.
 */
import type { Effect, TargetSpec } from '../ast/types';
import type { CardFace } from '../cards/definition';

/** The id of the target slot a spell cast for its awaken cost has (CR 702.113a). */
export const AWAKEN_TARGET_ID = 'awaken';

/** "Target land you control" (CR 702.113a), chosen only when the awaken cost was paid. */
export const AWAKEN_TARGET_SPEC: TargetSpec = {
  id: AWAKEN_TARGET_ID,
  what: {
    kind: 'object',
    filter: { types: ['land'], zone: 'battlefield', controller: 'you' },
  },
};

/** The number of +1/+1 counters the awaken cost of the face puts on the land, or null when the face has none. */
export function awakenCountersOf(face: CardFace | null): number | null {
  for (const alternative of face?.alternativeCosts ?? []) {
    if (alternative.kind === 'awaken') return alternative.counters;
  }
  return null;
}

/**
 * The spell ability of Awaken (CR 702.113a): `counters` +1/+1 counters on the land the awaken slot names, which becomes a 0/0 Elemental creature with haste, in addition to its other types
 * and for good (CR 611.2a, 205.1b, 613.1d, 613.4b). A land that is no longer a legal target as the spell resolves is left alone (CR 608.2b).
 */
export function awakenEffect(counters: number): Effect {
  const land = { kind: 'target', id: AWAKEN_TARGET_ID } as const;
  return {
    kind: 'sequence',
    effects: [
      { kind: 'addCounters', objects: land, counter: '+1/+1', count: counters },
      {
        kind: 'setTypes',
        objects: land,
        types: ['creature'],
        subtypes: ['Elemental'],
        additive: true,
        basePt: { power: 0, toughness: 0 },
        duration: 'permanent',
      },
      { kind: 'grantKeyword', objects: land, keyword: { kind: 'haste' }, duration: 'permanent' },
    ],
  };
}
