/**
 * The optional counter-removing additional cost that lowers the cost of a spell (CR 118.8, 601.2b, 601.2f, 122.1): "As an additional cost to cast this spell, you may remove any number of
 * +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way." The caster announces it as the spell is cast, after the waterbend
 * question and before the gift, X and the targets (CR 601.2b), because the number decides the total cost determined at CR 601.2f:
 *
 *   count  a `chooseX` decision of purpose `removeCountersReduction`, from `min` (the fewest that leave the whole cost payable with the choices made so far) to `max` (every counter the
 *          caster controls among the permanents the cost names: more than the reduction can use may be removed, and the reduction never goes below the colored part of the cost).
 *          Nothing is asked when no counter can be removed or when only one number leaves the cost payable. The number is kept on the spell (`StackData.countersRemoved`).
 *   which  a `choosePermanent` decision of purpose `removeCountersCost` and `forCost`, one counter at a time (CR 122.1), not asked when the counters of one permanent are all there is to
 *          choose from or every counter there is has to come off (the engine removes them and says so, `permanentsChosen` with `automatic`).
 *
 * The counters come off as they are chosen, before the cost is determined; `cancel` on either question rewinds the whole cast, counters included (CR 733). What the removal triggers is noted
 * with the question and goes on the stack above the spell once it is cast (CR 603.3), as for a cost of an activation.
 */
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import { getObject, patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { alternativeOfStack, canPayRequest, castAs, castOrigin, splicedRequest } from './cast-cost';
import { counterPickLabels } from './counter-pick';
import { faceOf } from './legality';
import { removalCounters } from './remove-counters-candidates';
import { removableCounters, removeCountersReductionOf } from './remove-counters-reduction';
import { type RemoveCountersSpec, removalPicks } from './remove-counters-spec';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import { sourceInfo } from './source-info';
import { collectTriggers } from './triggers';

/** The step the cast goes on to once the counters are settled: the gift, the cost choice, X, then the targets. */
export type AfterRemoveCountersReduction = (state: GameState, events: GameEvent[]) => Result;

/** Takes one counter of the kind off a permanent that has one, and says so (CR 122.1). */
function take(state: GameState, events: GameEvent[], id: ObjectId, counter: string): GameState {
  const obj = state.objects[id];
  if (obj === undefined) return state;
  const left = (obj.counters[counter] ?? 0) - 1;
  const { [counter]: _gone, ...rest } = obj.counters;
  events.push({ kind: 'counterRemoved', object: id, counter, count: 1 });
  return patchObject(state, id, {
    counters: left > 0 ? { ...obj.counters, [counter]: left } : rest,
  });
}

/** After the waterbend question: asks how many counters to remove, when the spell has the cost and the caster controls a counter to remove. */
export function toRemoveCounters(
  state: GameState,
  events: GameEvent[],
  after: AfterRemoveCountersReduction,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spell = getObject(state, casting.object);
  const stack = spell.stack;
  if (!stack) return fail('The spell is not on the stack');
  // Dawnhand Dissident (CR 601.2b, 118.8): the counters the linked-exile permission asks for come off first, one picked at a time.
  if (stack.linkedExileRemoveCounters !== undefined && stack.linkedExileCountersPaid !== true) {
    return removeLinkedNext(
      {
        ...state,
        casting: { ...casting, linkedCountersOwed: stack.linkedExileRemoveCounters.count },
      },
      events,
      after,
    );
  }
  const cost = removeCountersReductionOf(faceOf(state, spell));
  if (cost === null) return after(state, events);
  const max = removableCounters(state, casting.seat, casting.object, cost);
  if (max < 1) return after(state, events);
  // Costs are read from the state before the cast began (`casting.snapshot`), with the card as it was.
  const before = casting.snapshot;
  const card = getObject(before, casting.from);
  const request = {
    seat: casting.seat,
    spell: castAs(card, casting.seat, spell.face),
    ...castOrigin(casting),
    alternative: alternativeOfStack(stack),
    excluded: card.id,
    kicked: stack.kicked,
    modes: stack.chosenModes.length,
    modeSet: stack.chosenModes,
    ...(stack.kicks === undefined ? {} : { kicks: stack.kicks }),
    ...(stack.kickers === undefined ? {} : { kickers: stack.kickers }),
    ...splicedRequest(stack),
    ...(stack.replicated === undefined ? {} : { replicas: stack.replicated }),
    ...(stack.squads === undefined ? {} : { squads: stack.squads }),
    ...(stack.anyManaPaid === undefined ? {} : { anyMana: stack.anyManaPaid }),
    ...(stack.boughtBack === true ? { bought: true } : {}),
    ...(stack.offspringPaid === true ? { offspring: true } : {}),
    ...(stack.waterbent === true ? { waterbent: true } : {}),
  } as const;
  let min = 0;
  while (
    min < max &&
    !canPayRequest(before, casting.seat, request.spell, { ...request, countersRemoved: min })
  ) {
    min += 1;
  }
  // No number leaves the cost payable (it was checked beforehand): the later steps settle it. One number only: no choice to ask.
  if (!canPayRequest(before, casting.seat, request.spell, { ...request, countersRemoved: max })) {
    return after(state, events);
  }
  if (min === max) return startRemoving(state, events, min, after);
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(
      // The question shares the stage of the kicker question: it is answered before X and the targets.
      { ...state, casting: { ...casting, stage: 'kicker' } },
      {
        kind: 'chooseX',
        seat: casting.seat,
        source: casting.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'removeCountersReduction',
        min,
        max,
        perX: { mana: 0, life: 0 },
        cost: [cost],
      },
    ),
    events,
  );
}

/** The number is settled: the spell remembers it, and the counters come off one at a time. */
function startRemoving(
  state: GameState,
  events: GameEvent[],
  count: number,
  after: AfterRemoveCountersReduction,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const stack = getObject(state, casting.object).stack;
  if (!stack) return fail('The spell is not on the stack');
  const next = patchObject({ ...state, pending: null }, casting.object, {
    stack: { ...stack, countersRemoved: count },
  });
  return removeNext({ ...next, casting: { ...casting, countersOwed: count } }, events, after);
}

/** The answer to "how many counters to remove?" (CR 118.8, 601.2b): the caller checked the value against the decision's range. */
export function answerRemoveCountersReduction(
  state: GameState,
  value: number,
  after: AfterRemoveCountersReduction,
): Result {
  const casting = state.casting;
  const d = state.pending;
  if (
    casting?.stage !== 'kicker' ||
    d?.kind !== 'chooseX' ||
    d.purpose !== 'removeCountersReduction'
  ) {
    return fail('No number of counters to remove is being asked');
  }
  return startRemoving(state, [], value, after);
}

/** Takes the counters still owed: the engine removes them when there is no choice, else the caster is asked for the permanent of the next one. */
function removeNext(
  state: GameState,
  events: GameEvent[],
  after: AfterRemoveCountersReduction,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const owed = casting.countersOwed ?? 0;
  const { countersOwed: _done, ...rest } = casting;
  if (owed <= 0) return after({ ...state, casting: rest }, events);
  const spell = getObject(state, casting.object);
  const cost = removeCountersReductionOf(faceOf(state, spell));
  if (cost === null) return fail('The spell has no such cost');
  const { candidates, total } = removalCounters(
    state,
    casting.seat,
    casting.object,
    cost.among,
    cost.counter,
  );
  if (total < owed) return fail('You control too few counters to remove');
  // CR 118.3: no choice when one permanent gives them all, or when every counter there is has to come off.
  if (candidates.length === 1 || total === owed) {
    events.push({
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects: candidates,
      purpose: 'removeCountersCost',
      automatic: true,
    });
    let paid = state;
    let left = owed;
    for (const id of candidates) {
      while (left > 0 && (paid.objects[id]?.counters[cost.counter] ?? 0) > 0) {
        paid = take(paid, events, id, cost.counter);
        left -= 1;
      }
    }
    return after({ ...paid, casting: rest }, events);
  }
  return ok(
    setPending(collectTriggers({ ...state, casting: { ...casting, stage: 'kicker' } }, events), {
      kind: 'choosePermanent',
      seat: casting.seat,
      source: casting.object,
      purpose: 'removeCountersCost',
      min: 1,
      max: 1,
      legal: candidates,
      forCost: true,
    }),
    events,
  );
}

/** The answer to the permanent a counter comes off (CR 122.1): the caller checked it against the decision's candidates; one counter comes off it, then the next is asked. */
export function answerRemoveCountersPermanent(
  state: GameState,
  objects: readonly ObjectId[],
  after: AfterRemoveCountersReduction,
): Result {
  const casting = state.casting;
  const d = state.pending;
  if (
    casting?.stage !== 'kicker' ||
    casting.countersOwed === undefined ||
    d?.kind !== 'choosePermanent' ||
    d.purpose !== 'removeCountersCost'
  ) {
    return fail('No permanent is being chosen to remove a counter from for a cost');
  }
  const cost = removeCountersReductionOf(faceOf(state, getObject(state, casting.object)));
  const [id] = objects;
  if (cost === null || id === undefined || !d.legal.includes(id)) {
    return fail('That permanent has no such counter to remove');
  }
  const events: GameEvent[] = [
    {
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects,
      purpose: 'removeCountersCost',
      automatic: false,
    },
  ];
  const paid = take({ ...state, pending: null }, events, id, cost.counter);
  return removeNext(
    { ...paid, casting: { ...casting, countersOwed: casting.countersOwed - 1 } },
    events,
    after,
  );
}

/** The spec of the linked-exile permission's counters (Dawnhand Dissident), or null when the spell has none. */
function linkedSpec(state: GameState): RemoveCountersSpec | null {
  const casting = state.casting;
  const cost = casting
    ? state.objects[casting.object]?.stack?.linkedExileRemoveCounters
    : undefined;
  if (cost === undefined) return null;
  return { counter: undefined, count: cost.count, filter: cost.among, fromOne: false };
}

/**
 * Dawnhand Dissident (CR 601.2b, 118.3, 122.1): takes the counters of the linked-exile permission's additional cost still owed. The engine removes them when there is no choice (every
 * counter there is has to come off, or one kind on one permanent is all there is); else the caster picks the next counter (a `chooseOption` of purpose `counterPick` and `forCost`).
 * Once all are off the spell remembers it (`StackData.linkedExileCountersPaid`) and the cast goes on to the cost that lowers it.
 */
function removeLinkedNext(
  state: GameState,
  events: GameEvent[],
  after: AfterRemoveCountersReduction,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const spec = linkedSpec(state);
  if (spec === null) return fail('The spell has no such cost');
  const owed = casting.linkedCountersOwed ?? 0;
  if (owed <= 0) {
    const { linkedCountersOwed: _done, ...rest } = casting;
    const stack = getObject(state, casting.object).stack;
    if (!stack) return fail('The spell is not on the stack');
    const paid = patchObject({ ...state, casting: rest }, casting.object, {
      stack: { ...stack, linkedExileCountersPaid: true },
    });
    return toRemoveCounters(paid, events, after);
  }
  const { picks, total } = removalPicks(state, casting.seat, casting.object, spec, owed, undefined);
  if (total < owed) return fail('You control too few counters to remove');
  if (picks.length === 1 || total === owed) {
    events.push({
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects: [...new Set(picks.map((p) => p.object))],
      purpose: 'removeCountersCost',
      automatic: true,
    });
    let paid = state;
    let rest = owed;
    for (const pick of picks) {
      while (rest > 0 && (paid.objects[pick.object]?.counters[pick.counter] ?? 0) > 0) {
        paid = take(paid, events, pick.object, pick.counter);
        rest -= 1;
      }
    }
    return removeLinkedNext(
      { ...paid, casting: { ...casting, linkedCountersOwed: 0 } },
      events,
      after,
    );
  }
  const info = sourceInfo(state, casting.object);
  return ok(
    setPending(collectTriggers({ ...state, casting: { ...casting, stage: 'kicker' } }, events), {
      kind: 'chooseOption',
      seat: casting.seat,
      purpose: 'counterPick',
      options: counterPickLabels(state, casting.seat, picks),
      counterPicks: picks,
      source: casting.object,
      sourceName: info?.name ?? '',
      sourceOracleText: info?.oracleText ?? '',
      forCost: true,
    }),
    events,
  );
}

/** The answer to the counter picked for the linked-exile permission's cost (Dawnhand Dissident, CR 122.1): one counter comes off, then the next is asked. */
export function answerLinkedRemoveCountersPick(
  state: GameState,
  option: string,
  after: AfterRemoveCountersReduction,
): Result {
  const casting = state.casting;
  const d = state.pending;
  const spec = linkedSpec(state);
  if (
    casting?.stage !== 'kicker' ||
    casting.linkedCountersOwed === undefined ||
    spec === null ||
    d?.kind !== 'chooseOption' ||
    d.purpose !== 'counterPick'
  ) {
    return fail('No counter is being chosen to remove for a cost');
  }
  const { picks } = removalPicks(
    state,
    casting.seat,
    casting.object,
    spec,
    casting.linkedCountersOwed,
    undefined,
  );
  const pick = picks[counterPickLabels(state, casting.seat, picks).indexOf(option)];
  if (pick === undefined) return fail('That is not one of the options');
  const events: GameEvent[] = [
    {
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects: [pick.object],
      purpose: 'removeCountersCost',
      automatic: false,
    },
  ];
  const paid = take({ ...state, pending: null }, events, pick.object, pick.counter);
  return removeLinkedNext(
    { ...paid, casting: { ...casting, linkedCountersOwed: casting.linkedCountersOwed - 1 } },
    events,
    after,
  );
}
