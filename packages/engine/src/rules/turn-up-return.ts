/**
 * The cost "Return two Islands you control to their owner's hand." of turning a permanent face up (CR 116.2b, 702.37e, 118.3; `AlternativeCost.turnUpReturn`): the chosen permanents go to
 * their owners' hands, one after another. A commander's owner may put it into the command zone instead (CR 903.9b): the action stops with that question, the permanents still to
 * return kept in `GameState.turnUpReturn`, and goes on with the answer.
 */
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { moveObject } from './zones';

export type TurnUpReturned =
  | { readonly kind: 'done'; readonly state: GameState; readonly events: readonly GameEvent[] }
  | {
      readonly kind: 'paused';
      readonly state: GameState;
      readonly events: readonly GameEvent[];
      readonly decision: NewDecision;
    }
  | { readonly kind: 'illegal' };

/** Returns `queue` for `seat` to turn `source` face up; `answer` is the owner's answer for the commander at the head of the queue. */
export function returnForTurnUp(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  queue: readonly ObjectId[],
  answer: boolean | null,
): TurnUpReturned {
  const events: GameEvent[] = [];
  let current = state;
  let choice = answer;
  for (const [i, id] of queue.entries()) {
    const obj = current.objects[id];
    if (obj?.zone !== 'battlefield' || controllerOf(current, obj) !== seat) {
      return { kind: 'illegal' };
    }
    const moved = moveObject(current, { object: id, to: 'hand', commanderChoice: choice });
    choice = null;
    if (moved.kind === 'needsDecision') {
      return {
        kind: 'paused',
        state: { ...current, turnUpReturn: { seat, source, queue: queue.slice(i) } },
        events,
        decision: moved.decision,
      };
    }
    current = moved.state;
    events.push(...moved.events);
  }
  const { turnUpReturn: _done, ...rest } = current;
  return { kind: 'done', state: rest, events };
}
