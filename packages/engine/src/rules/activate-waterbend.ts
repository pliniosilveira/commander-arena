/**
 * The waterbend cost of an activated ability (CR 701.67a, 701.67b, 602.2b, 601.2g-h): "Waterbend {6}: Draw a card." Its generic mana is paid as the other mana of the ability is,
 * and the activator may tap up to that many untapped artifacts and creatures they control for it, one for each {1}. The permanents are chosen before the mana is paid, so the mana
 * comes from the sources still untapped (CR 601.2h: the costs are paid in the order the player likes).
 *
 * - The question is a `choosePermanent` of purpose `waterbendCost` (`forCost`, `min` 0): a player who would rather pay all in mana answers with nothing, and `cancel` rewinds the
 *   activation (CR 733). It is not asked when nothing may be tapped. The ability can be activated only when the whole cost can be paid some way (CR 118.3, `costRefusal`).
 * - An answer that leaves a cost the mana cannot pay is refused: the activation could not be finished.
 * - The mana of the cost left to pay is what `activationCosts` reads with `ActivationContext.waterbent` generic mana taken off.
 */
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { patchObject } from '../state/ops';
import type { ActivationContext, CastingContext, GameState } from '../state/types';
import { activationCosts, type CostBreakdown, planActivationMana } from './activate-costs';
import { unmaskBeforeTap } from './masked';
import { fail, ok, type Result } from './result';
import { setPending } from './set-pending';
import { collectTriggers } from './triggers';
import {
  manaAfterWaterbend,
  tappedFor,
  waterbendCandidates,
  waterbendCap,
  waterbendSets,
} from './waterbend-cost';

/** What the activation does once the permanents are tapped: the rest of the cost. */
export type AfterWaterbend = (state: GameState, events: GameEvent[]) => Result;

function inProgress(
  state: GameState,
): { casting: CastingContext; activation: ActivationContext } | null {
  const casting = state.casting;
  const activation = casting?.activation ?? null;
  return casting && activation ? { casting, activation } : null;
}

/** Whether the mana of the cost left after the taps can be paid from what is untapped (CR 601.2g-h): nothing left needs no plan. */
export function manaPayableAfter(
  seat: SeatId,
  source: ObjectId,
  costs: CostBreakdown,
): (after: GameState, left: readonly string[]) => boolean {
  return (after, left) =>
    left.length === 0 || planActivationMana(after, seat, source, { ...costs, mana: left }) !== null;
}

/** The waterbend cost, once the other costs that need no choice are paid: the activator is asked what to tap, or the cost goes on with no taps. */
export function payWaterbend(state: GameState, events: GameEvent[], next: AfterWaterbend): Result {
  const going = inProgress(state);
  if (!going) return fail('No activation is in progress');
  const { casting, activation } = going;
  const costs = activationCosts(activation);
  if (costs === null || costs.waterbend === 0 || activation.waterbent !== undefined) {
    return next(state, events);
  }
  const cap = waterbendCap(costs.waterbend, costs.mana);
  const legal = waterbendCandidates(state, casting.seat);
  if (cap === 0 || legal.length === 0) return settle(state, events, [], true, next);
  const sets = waterbendSets(
    state,
    casting.seat,
    cap,
    costs.mana,
    manaPayableAfter(casting.seat, activation.source, costs),
  );
  if (sets.length === 0) return fail('You cannot pay the waterbend cost');
  const paused: GameState = { ...state, casting: { ...casting, stage: 'waterbend' } };
  return ok(
    setPending(collectTriggers(paused, events), {
      kind: 'choosePermanent',
      seat: casting.seat,
      source: casting.object,
      purpose: 'waterbendCost',
      min: 0,
      max: cap,
      legal,
      forCost: true,
      choices: sets,
    }),
    events,
  );
}

/** Taps the permanents (CR 701.67a), remembers how many paid for generic mana, and goes on with the cost. */
function settle(
  state: GameState,
  events: GameEvent[],
  objects: readonly ObjectId[],
  automatic: boolean,
  next: AfterWaterbend,
): Result {
  const casting = state.casting;
  const activation = casting?.activation ?? null;
  if (!casting || !activation) return fail('No activation is in progress');
  if (objects.length > 0) {
    events.push({
      kind: 'permanentsChosen',
      seat: casting.seat,
      source: casting.object,
      objects,
      purpose: 'waterbendCost',
      automatic,
    });
  }
  let tapped = unmaskBeforeTap(state, objects, events);
  for (const id of objects) {
    tapped = patchObject(tapped, id, { tapped: true });
    events.push({ kind: 'tapped', object: id, by: casting.seat });
  }
  return next(
    {
      ...tapped,
      casting: { ...casting, activation: { ...activation, waterbent: objects.length } },
    },
    events,
  );
}

/** The answer to the waterbend question: the caller checked it against the decision's candidates and count. A set that leaves a cost nothing can pay is refused. */
export function answerWaterbendCost(
  state: GameState,
  objects: readonly ObjectId[],
  next: AfterWaterbend,
): Result {
  const going = inProgress(state);
  if (!going || going.casting.stage !== 'waterbend') {
    return fail('No permanents are being chosen to tap for a waterbend cost');
  }
  const { casting, activation } = going;
  const costs = activationCosts(activation);
  if (costs === null || costs.waterbend === 0) return fail('The ability has no waterbend cost');
  const left = manaAfterWaterbend(costs.mana, objects.length);
  const payable = manaPayableAfter(casting.seat, activation.source, costs);
  if (!payable(tappedFor(state, objects), left)) {
    return fail('That would leave a cost you cannot pay');
  }
  return settle({ ...state, pending: null }, [], objects, false, next);
}
