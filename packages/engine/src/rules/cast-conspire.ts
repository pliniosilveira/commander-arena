/**
 * Conspire (CR 702.78a, 702.78b), the cost half: "As an additional cost to cast this spell, you may tap two untapped creatures you control that each share a color with it." It is
 * asked once the mana is paid (CR 601.2g-h), one question for each instance of conspire the spell has, in two steps: whether to pay it (a `confirmOptional` decision of purpose
 * `conspire`, asked only when two such creatures can be tapped) and, when more than two can be, which two (a `choosePermanent` decision of purpose `tap` with `forCost`, `min` and `max`
 * 2); with exactly two nothing is chosen and the engine taps them, saying so (`permanentsChosen`, `automatic`). The spell remembers how many instances were paid
 * (`StackData.conspired`), which the trigger that copies it reads (`rules/derive-keywords.ts`). `cancel` rewinds the whole cast (CR 733).
 *
 * The number of instances is fixed when the total cost is determined (CR 601.2b, 601.2f, `conspireInstancesOf` in `rules/cast-cost.ts`): a spell that loses conspire as the other costs
 * are paid (Wort, the Raidmother sacrificed for an additional cost) is still asked, and does not trigger, because the trigger is read from the spell once it is cast.
 */
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getObject, patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { derive } from './derive';
import { unmaskBeforeTap } from './masked';
import { fail, ok, type Result } from './result';
import { tapCandidates } from './sacrifice';
import { setPending } from './set-pending';
import { sourceInfo } from './source-info';
import { collectTriggers } from './triggers';

/** What happens once every instance of conspire is settled: the next additional cost, or the cast itself. */
export type AfterConspire = (state: GameState, events: GameEvent[]) => Result;

function pause(state: GameState, events: GameEvent[], decision: NewDecision): Result {
  return ok(setPending(collectTriggers(state, events), decision), events);
}

/**
 * The untapped creatures `seat` controls that each share a color with `spell` (CR 702.78a, 105.1): the ones that may be tapped for a conspire cost. Summoning sickness does not matter
 * (CR 302.6: only the creature's own {T} ability is held back by it). A colorless spell shares a color with none.
 */
export function conspireCandidates(state: GameState, seat: SeatId, spellId: ObjectId): ObjectId[] {
  const spell = state.objects[spellId];
  if (spell === undefined) return [];
  const colors = derive(state, spell).colors;
  if (colors.length === 0) return [];
  return tapCandidates(state, seat, spellId, { types: ['creature'] }).filter((id) => {
    const creature = state.objects[id];
    return creature !== undefined && derive(state, creature).colors.some((c) => colors.includes(c));
  });
}

/**
 * Asks about the next instance of conspire the spell has, if one can be paid: two creatures that share a color with it can be tapped. An instance with fewer is skipped (nothing is
 * asked, as for a casualty no creature can pay). Goes on with `after` when none is left.
 */
export function payConspire(state: GameState, events: GameEvent[], after: AfterConspire): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  const left = casting.extra?.conspire ?? 0;
  if (left <= 0 || casting.extra === undefined) return after(state, events);
  const extra = { ...casting.extra, conspire: left - 1 };
  const candidates = conspireCandidates(state, casting.seat, casting.object);
  if (candidates.length < 2) {
    return payConspire({ ...state, casting: { ...casting, extra } }, events, after);
  }
  const info = sourceInfo(state, casting.object);
  return pause(
    {
      ...state,
      casting: { ...casting, stage: 'tap', extra: { ...extra, conspireAsked: 'confirm' } },
    },
    events,
    {
      kind: 'confirmOptional',
      seat: casting.seat,
      source: casting.object,
      sourceName: info?.name ?? '',
      sourceOracleText: info?.oracleText ?? '',
      purpose: 'conspire',
      tapCandidates: candidates,
    },
  );
}

/** Taps the two creatures chosen for an instance of conspire, remembers the payment on the spell and goes on with the next instance. */
function conspireTapped(
  state: GameState,
  events: GameEvent[],
  chosen: readonly ObjectId[],
  automatic: boolean,
  after: AfterConspire,
): Result {
  const casting = state.casting;
  if (!casting) return fail('No cast in progress');
  let next = state;
  events.push({
    kind: 'permanentsChosen',
    seat: casting.seat,
    source: casting.object,
    objects: chosen,
    purpose: 'tap',
    automatic,
  });
  next = unmaskBeforeTap(next, chosen, events);
  for (const id of chosen) {
    next = patchObject(next, id, { tapped: true });
    events.push({ kind: 'tapped', object: id, by: casting.seat });
  }
  const stack = getObject(next, casting.object).stack;
  if (stack !== null) {
    next = patchObject(next, casting.object, {
      stack: { ...stack, conspired: (stack.conspired ?? 0) + 1 },
    });
  }
  const settled = next.casting;
  if (settled?.extra === undefined) return fail('No cast in progress');
  const { conspireAsked: _asked, ...extra } = settled.extra;
  return payConspire({ ...next, casting: { ...settled, extra } }, events, after);
}

/**
 * The answer to "tap two creatures to pay the conspire cost?" (CR 702.78a, 601.2b): declining goes on to the next instance; accepting taps the two creatures when there are exactly two
 * that can be, and asks which two otherwise.
 */
export function answerConspire(state: GameState, accept: boolean, after: AfterConspire): Result {
  const casting = state.casting;
  const d = state.pending;
  if (
    casting?.extra?.conspireAsked !== 'confirm' ||
    d?.kind !== 'confirmOptional' ||
    d.purpose !== 'conspire'
  ) {
    return fail('No conspire cost is being asked');
  }
  const settled = { ...state, pending: null };
  const { conspireAsked: _asked, ...extra } = casting.extra;
  const cleared: GameState = { ...settled, casting: { ...casting, extra } };
  if (!accept) return payConspire(cleared, [], after);
  const candidates = conspireCandidates(cleared, casting.seat, casting.object);
  if (candidates.length < 2) return payConspire(cleared, [], after);
  if (candidates.length === 2) return conspireTapped(cleared, [], candidates, true, after);
  return pause(
    {
      ...cleared,
      casting: { ...casting, stage: 'tap', extra: { ...extra, conspireAsked: 'tap' } },
    },
    [],
    {
      kind: 'choosePermanent',
      seat: casting.seat,
      source: casting.object,
      purpose: 'tap',
      min: 2,
      max: 2,
      legal: candidates,
      forCost: true,
    },
  );
}

/** The answer to the question of which two creatures to tap for an instance of conspire; the caller checked it against the decision. */
export function answerConspireTap(
  state: GameState,
  chosen: readonly ObjectId[],
  after: AfterConspire,
): Result {
  const casting = state.casting;
  if (casting?.extra?.conspireAsked !== 'tap')
    return fail('No conspire creatures are being tapped');
  const legal = conspireCandidates(state, casting.seat, casting.object);
  if (
    chosen.length !== 2 ||
    new Set(chosen).size !== 2 ||
    !chosen.every((c) => legal.includes(c))
  ) {
    return fail('Those creatures cannot be tapped for the conspire cost');
  }
  return conspireTapped({ ...state, pending: null }, [], chosen, false, after);
}
