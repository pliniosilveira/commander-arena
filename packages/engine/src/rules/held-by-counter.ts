/**
 * "For as long as that creature has a duty counter on it, it is goaded, can't attack you or a permanent you control, and can't block creatures you control." (Immortal Obligation;
 * CR 611.2b, 122.1, 701.15a, 508.1a, 509.1a): continuous effects of a resolving spell or ability whose duration is "for as long as" the creature has a counter of a kind. Each is one
 * continuous effect on the creature that the engine ends, for good, once the creature has no such counter or has left the battlefield (`endLostControlEffects`).
 */
import type { Effect } from '../ast/types';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, ContinuousEffect, GameState } from '../state/types';
import { derive } from './derive';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

export function runHeldByCounter(
  state: GameState,
  node: Extract<Effect, { kind: 'heldByCounter' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  let next = state;
  const made: ContinuousEffect[] = [];
  for (const id of resolveObjects(state, node.objects, ctx, targets)) {
    const obj = next.objects[id];
    // CR 611.2b: a creature with no such counter as the effect begins gets nothing (the duration is over before it starts).
    if (obj?.zone !== 'battlefield' || (obj.counters[node.counter] ?? 0) <= 0) continue;
    if (!derive(next, obj).types.includes('creature')) continue;
    const until = { kind: 'whileHasCounter' as const, object: id, counter: node.counter };
    const changes: ContinuousEffect['change'][] = [
      // CR 701.15a: goaded by the controller of the effect (701.15d: goaded again by the same player adds no requirement; `goadersOf` counts a player once).
      ...(node.goaded === true ? [{ kind: 'goaded' as const, by: ctx.controller }] : []),
      // CR 508.1a, 506.3: the player and the planeswalkers that player controls.
      ...(node.cantAttackYou === true
        ? [{ kind: 'cantAttackPlayer' as const, seat: ctx.controller }]
        : []),
      // CR 509.1a: it can't block a creature the controller of the effect controls.
      ...(node.cantBlockYours === true
        ? [{ kind: 'cantBlockControlledBy' as const, seat: ctx.controller }]
        : []),
    ];
    for (const change of changes) {
      const [timestamp, stamped] = allocateTimestamp(next);
      next = stamped;
      made.push({ id: `ce${timestamp}`, timestamp, objects: [id], until, change });
    }
  }
  if (made.length === 0) return done(state);
  return done({ ...next, continuousEffects: [...next.continuousEffects, ...made] });
}
