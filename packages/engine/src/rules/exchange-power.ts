/**
 * "Exchange its power and the power of target creature it's blocking until end of combat." (Serene Master; CR 701.12a, 701.12g, 613.4b).
 *
 * Each of the two creatures gets the power the other has as the ability resolves, counters and modifications included (the ruling of 2013-10-17): a continuous effect sets it in layer 7b,
 * so what modifies a creature's power still applies on top. If the exchange can't be completed, none of it happens (CR 701.12a).
 */
import type { Effect } from '../ast/types';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, ContinuousEffect, GameState } from '../state/types';
import { derive } from './derive';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

export function runExchangePower(
  state: GameState,
  effect: Extract<Effect, { kind: 'exchangePower' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const one = (ref: typeof effect.first) => {
    const [id, ...more] = resolveObjects(state, ref, ctx, targets);
    const obj = id === undefined || more.length > 0 ? undefined : state.objects[id];
    if (obj?.zone !== 'battlefield') return null;
    const view = derive(state, obj);
    return view.types.includes('creature') && view.power !== null
      ? { id: obj.id, power: view.power }
      : null;
  };
  const first = one(effect.first);
  const second = one(effect.second);
  if (first === null || second === null || first.id === second.id) return done(state);
  let next = state;
  for (const [creature, power] of [
    [first.id, second.power],
    [second.id, first.power],
  ] as const) {
    const [timestamp, stamped] = allocateTimestamp(next);
    const set: ContinuousEffect = {
      id: `ce${timestamp}`,
      timestamp,
      objects: [creature],
      until: effect.duration === 'thisCombat' ? 'endOfCombat' : 'endOfTurn',
      change: { kind: 'setPt', power, toughness: null },
    };
    next = { ...stamped, continuousEffects: [...stamped.continuousEffects, set] };
  }
  return done(next);
}
