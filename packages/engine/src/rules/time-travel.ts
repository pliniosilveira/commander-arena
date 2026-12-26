/**
 * "Time travel" (CR 701.56a): the controller chooses any number of permanents they control with a time counter and of suspended cards they own, and for each puts a time counter
 * on it or removes one. All the changes happen at the same time (Scryfall ruling). Asked as two `choosePermanent` decisions, `timeTravelRemove` and then `timeTravelAdd` (the
 * objects chosen to lose a counter are not offered again); nothing is applied until both are answered, so nothing moves in between. Also the choice of one suspended card that
 * loses time counters (Amy Pond, `removeSuspendedTime`).
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { controllerOf } from './control';
import { counterBonuses } from './counter-bonus';
import { counterRemovalLocked } from './counter-lock';
import { counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { hasSuspend } from './later-triggers';
import { done, type StepOutcome } from './step-outcome';
import { TIME_COUNTER } from './time-counter';

type TimeTravelInstruction = Extract<Instruction, { kind: 'timeTravel' }>;
type RemoveSuspendedInstruction = Extract<Instruction, { kind: 'removeSuspendedTime' }>;

/** CR 702.62b: the suspended cards `seat` owns, in the order they came to exile. */
export function suspendedCards(state: GameState, seat: SeatId): ObjectId[] {
  return state.exile.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      card.owner === seat &&
      (card.counters[TIME_COUNTER] ?? 0) > 0 &&
      hasSuspend(state, card)
    );
  });
}

/** The permanents `seat` controls with a time counter on them (CR 701.56a). A phased-out permanent is not on the battlefield list (CR 702.26b). */
function timedPermanents(state: GameState, seat: SeatId): ObjectId[] {
  return state.battlefield.filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined &&
      controllerOf(state, obj) === seat &&
      (obj.counters[TIME_COUNTER] ?? 0) > 0
    );
  });
}

/** What a time travel of `seat` can choose among: their permanents with time counters, then their suspended cards. */
export function timeTravelCandidates(state: GameState, seat: SeatId): ObjectId[] {
  return [...timedPermanents(state, seat), ...suspendedCards(state, seat)];
}

/** Takes up to `count` time counters off each of `ids`; a counter that can't be removed stays (CR 122.1d). */
function removeTime(
  state: GameState,
  ids: readonly ObjectId[],
  count: number,
  by: SeatId,
): { state: GameState; events: GameEvent[] } {
  let next = state;
  const events: GameEvent[] = [];
  for (const id of ids) {
    const obj = next.objects[id];
    if (obj === undefined || counterRemovalLocked(next, obj, TIME_COUNTER)) continue;
    const had = obj.counters[TIME_COUNTER] ?? 0;
    const removed = Math.min(had, count);
    if (removed <= 0) continue;
    const { [TIME_COUNTER]: _gone, ...rest } = obj.counters;
    next = patchObject(next, id, {
      counters: had > removed ? { ...obj.counters, [TIME_COUNTER]: had - removed } : rest,
    });
    events.push({
      kind: 'counterRemoved',
      object: id,
      counter: TIME_COUNTER,
      count: removed,
      by,
    });
  }
  return { state: next, events };
}

export function runTimeTravel(
  state: GameState,
  res: ResolutionContext,
  ins: TimeTravelInstruction,
): StepOutcome {
  const seat = res.controller;
  const removing = ins.remove === null;
  const taken = new Set(ins.remove ?? []);
  const legal = timeTravelCandidates(state, seat).filter((id) => !taken.has(id));
  if (ins.chosen === null && legal.length > 0) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat,
        source: res.object,
        purpose: removing ? 'timeTravelRemove' : 'timeTravelAdd',
        min: 0,
        max: legal.length,
        legal,
      },
    };
  }
  const chosen = ins.chosen ?? [];
  if (removing) {
    return done(state, [], [{ kind: 'timeTravel', remove: chosen, chosen: null }]);
  }
  // CR 701.56a: both answers are in, so the counters come off and go on together.
  const taking = removeTime(state, ins.remove ?? [], 1, seat);
  let next = taking.state;
  const events = [...taking.events];
  const blockers = counterBlockers(state);
  const bonuses = counterBonuses(state);
  for (const id of chosen) {
    const put = putCountersOn(state, next, id, TIME_COUNTER, 1, seat, blockers, bonuses);
    next = put.state;
    events.push(...put.events);
  }
  return done(next, events);
}

/** "Choose a suspended card you own and remove that many time counters from it" (CR 702.62b): with one such card there is nothing to choose, with none nothing happens. */
export function runRemoveSuspendedTime(
  state: GameState,
  res: ResolutionContext,
  ins: RemoveSuspendedInstruction,
): StepOutcome {
  const legal = suspendedCards(state, res.controller);
  const [only, ...more] = legal;
  if (ins.chosen === null && more.length > 0) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: res.controller,
        source: res.object,
        purpose: 'suspendedRemove',
        min: 1,
        max: 1,
        legal,
      },
    };
  }
  const ids = ins.chosen ?? (only === undefined ? [] : [only]);
  const out = removeTime(state, ids, ins.count, res.controller);
  return done(out.state, out.events);
}
