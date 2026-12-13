/**
 * "Return up to X target artifact and/or non-Aura enchantment cards ... to the battlefield. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types."
 * (CR 205.1b, 613.1d, 613.4b, 400.7; `moveToZone.asCreature`, Dance of the Manse): the permanent a card becomes as it is put onto the battlefield is a creature from the moment it
 * exists, as two continuous effects of its own that last as long as it stays on the battlefield (a new object each time, CR 400.7): layer 4 adds the creature card type to the types
 * it has, then layer 7b sets its power and toughness. Both have timestamps of their own, so an effect that later sets its power and toughness (CR 613.7) overrides these numbers,
 * while one that sets none (crewing a Vehicle) leaves them.
 */
import type { ObjectId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type { AsCreature, ContinuousChange, GameState } from '../state/types';

export function enterAsCreature(state: GameState, id: ObjectId, asCreature: AsCreature): GameState {
  if (state.objects[id] === undefined) return state;
  const changes: readonly ContinuousChange[] = [
    { kind: 'setTypes', types: ['creature'], additive: true },
    { kind: 'setPt', power: asCreature.power, toughness: asCreature.toughness },
  ];
  let next = state;
  for (const change of changes) {
    const [stamp, stamped] = allocateTimestamp(next);
    next = {
      ...stamped,
      continuousEffects: [
        ...stamped.continuousEffects,
        { id: `ce${stamp}`, timestamp: stamp, objects: [id], until: 'permanent', change },
      ],
    };
  }
  return next;
}
