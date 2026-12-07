/**
 * One-shot effects on the combat damage a creature deals (CR 614.1a, 615.8, 510.2, 611.2c; Impulsive Maneuvers): "the next time that creature would deal combat damage this turn,
 * it deals double that damage instead" (`doubleNextCombatDamage`) and "..., prevent that damage" (a `preventDamage` shield with `once`).
 *
 * "The next time" is one time for all the damage the creature deals in a damage step (CR 510.2: the combat damage of a step is dealt simultaneously, so a creature that
 * damages several blockers deals its damage once), however many recipients. The effect therefore goes on applying to the events of the step it was first used in
 * (`spentAt`, "turn:step") and applies to no later step: a double strike creature's regular damage step comes after its first strike damage step.
 */
import type { Effect } from '../ast/types';
import type { ObjectId } from '../ids';
import { allocateTimestamp } from '../state/ops';
import type { ChosenTarget, ContinuousEffect, GameState } from '../state/types';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

/** The step the game is in, as a key: the "time" of CR 510.2 (the turn and its step; combat damage is dealt in the first strike and the regular damage steps). */
export const stepKey = (state: GameState): string => `${state.turn.number}:${state.turn.step}`;

/** Whether a one-shot effect used (or not yet used) at `spentAt` still applies in the step the game is in now. */
export const onceStillApplies = (state: GameState, spentAt: string | undefined): boolean =>
  spentAt === undefined || spentAt === stepKey(state);

/** The effects with the id of `id`, marked as used in the step the game is in now (the combat damage of that step is still covered). */
export function markSpent(state: GameState, id: string): GameState {
  return {
    ...state,
    continuousEffects: state.continuousEffects.map((e) =>
      e.id === id && (e.change.kind === 'doubleDamageOnce' || e.change.kind === 'preventDamage')
        ? { ...e, change: { ...e.change, spentAt: stepKey(state) } }
        : e,
    ),
  };
}

/** A one-shot doubling of combat damage, as the state holds it. */
export type DoubleOnce = ContinuousEffect & {
  change: Extract<ContinuousEffect['change'], { kind: 'doubleDamageOnce' }>;
};

export const isDoubleOnce = (e: ContinuousEffect): e is DoubleOnce =>
  e.change.kind === 'doubleDamageOnce';

/**
 * "The next time that creature would deal combat damage this turn, it deals double that damage instead" resolves (CR 614.1a, 615.8): the creature is fixed now; nothing is made when it
 * is not found on the battlefield (CR 608.2b).
 */
export function runDoubleNextCombatDamage(
  state: GameState,
  node: Extract<Effect, { kind: 'doubleNextCombatDamage' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const sources = resolveObjects(state, node.by, ctx, targets).filter(
    (id) => state.objects[id]?.zone === 'battlefield',
  );
  if (sources.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const effect: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    until: 'endOfTurn',
    change: { kind: 'doubleDamageOnce', sources: sources as readonly ObjectId[] },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, effect] });
}
