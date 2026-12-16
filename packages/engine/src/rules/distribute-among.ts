/**
 * "Distribute a number of +1/+1 counters ... among any number of creatures you control" (CR 608.2d, 608.2h, 122.6; Vastwood Hydra): an effect that divides counters among objects it
 * does not target. A division among targets is announced as the spell or ability goes on the stack (CR 601.2d, `distributeCounters`, `TargetSpec.divide`); this one is not, so the player
 * "chooses the amount and division such that each chosen player or object receives at least one of whatever is being divided" as the effect is applied (CR 608.2d).
 *
 * The count is read once as the effect starts (CR 608.2h), so it is already a number here. The player then chooses one counter at a time which of the objects the effect named gets it:
 * a `choosePermanent` decision of purpose 'distributeCounters' (`min` = `max` = 1), asked while counters are left and more than one object could take them. Every counter is given to
 * an object that is on the battlefield and can have counters of the kind (CR 122.6), so each object chosen at least once has at least one, and an object never chosen has none. When
 * all the counters are given out each object's share is put on it as one placement, by the controller of the effect: a replacement effect of counters put on a permanent
 * (`countersPlus`, CR 614.1a) applies once to each share, as it would to any other placement, and a permanent that left the battlefield meanwhile gets none.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { counterBonuses } from './counter-bonus';
import { counterBlocked, counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { done, type StepOutcome } from './step-outcome';

type DistributeCounters = Extract<Instruction, { kind: 'distributeCounters' }>;

/** The objects of the effect that could take another counter now (CR 122.6): on the battlefield, and not barred from having counters of the kind. */
export function distributionCandidates(state: GameState, ins: DistributeCounters) {
  return ins.among.filter((id) => {
    const obj = state.objects[id];
    return (
      obj !== undefined && obj.zone === 'battlefield' && !counterBlocked(state, obj, ins.counter)
    );
  });
}

/** `count` more counters for `id` in the list of shares: the object's own entry grows, a new one goes last. */
function withShare(
  given: DistributeCounters['given'],
  id: ObjectId,
  count: number,
): DistributeCounters['given'] {
  return given.some((g) => g.object === id)
    ? given.map((g) => (g.object === id ? { ...g, count: g.count + count } : g))
    : [...given, { object: id, count }];
}

/** Puts each share on its object as one placement (CR 122.6, 614.1a). */
function putShares(state: GameState, by: SeatId, ins: DistributeCounters): StepOutcome {
  const blockers = counterBlockers(state);
  const bonuses = counterBonuses(state);
  const events: GameEvent[] = [];
  let next = state;
  for (const share of ins.given) {
    if (share.count <= 0) continue;
    const put = putCountersOn(
      state,
      next,
      share.object,
      ins.counter,
      share.count,
      by,
      blockers,
      bonuses,
    );
    next = put.state;
    events.push(...put.events);
  }
  return done(next, events);
}

/** Runs `distributeCounters` for the controller of the spell or ability. */
export function runDistributeCounters(
  state: GameState,
  res: ResolutionContext,
  ins: DistributeCounters,
): StepOutcome {
  if (ins.left <= 0) return putShares(state, res.controller, ins);
  const candidates = distributionCandidates(state, ins);
  // Nothing left that could take a counter: the ones already given are all there is to put (CR 608.2d: an impossible choice can't be made).
  if (candidates.length === 0) return putShares(state, res.controller, ins);
  const [only] = candidates;
  // One object could take them all: there is nothing to choose between, so it gets them (CR 608.2d).
  if (candidates.length === 1 && only !== undefined) {
    return putShares(state, res.controller, {
      ...ins,
      left: 0,
      given: withShare(ins.given, only, ins.left),
    });
  }
  if (ins.chosen === null) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat: res.controller,
        source: res.object,
        purpose: 'distributeCounters',
        min: 1,
        max: 1,
        legal: candidates,
      },
    };
  }
  const [pick] = ins.chosen;
  // An answer that is no longer one of the candidates cannot happen between the question and its answer; the first candidate takes the counter then.
  const to = pick !== undefined && candidates.includes(pick) ? pick : candidates[0];
  if (to === undefined) return putShares(state, res.controller, ins);
  return done(
    state,
    [],
    [{ ...ins, left: ins.left - 1, given: withShare(ins.given, to, 1), chosen: null }],
  );
}
