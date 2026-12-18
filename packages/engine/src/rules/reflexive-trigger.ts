/**
 * The placeholder trigger of a reflexive triggered ability (CR 603.12), and the reflexive ability a copy replacement creates (`entersAsCopy.whenYouDo`). Kept apart from
 * `may-effects.ts` so that `enters-copy.ts` can make one without importing the effects.
 */
import type { Effect, Trigger } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { PendingTrigger } from '../state/types';

/**
 * The text a reflexive triggered ability carries in place of an event: it has no event to match (CR 603.12: it triggers because
 * of what happened earlier in the resolution that created it), so nothing ever reads this; it only makes the ability a
 * `TriggeredAbility`, which the stack and the view treat like any other.
 */
export const REFLEXIVE_TRIGGER: Trigger = { kind: 'step', step: 'endStep', whose: 'you' };

/**
 * Wall of Stolen Identity (CR 603.12, 707.9; `entersAsCopy.whenYouDo`): "When you do, tap the copied creature ...": the reflexive ability the copy replacement creates as the permanent
 * enters as a copy. Its source is that permanent and its controller the permanent's controller; it carries the permanent copied (`moved`).
 */
export function copyReflexive(
  source: ObjectId,
  controller: SeatId,
  effect: Effect,
  copied: ObjectId,
): PendingTrigger {
  return {
    source,
    controller,
    abilityIndex: -1,
    ability: { kind: 'triggered', trigger: REFLEXIVE_TRIGGER, effect },
    subject: null,
    movedBefore: [copied],
  };
}
