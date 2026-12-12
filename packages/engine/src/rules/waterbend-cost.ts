/**
 * The pure part of the waterbend cost of an activated ability (CR 701.67a, 701.67b, 602.2b): "Waterbend {6}: Draw a card." The activator pays {6}, and for each generic mana in it
 * may tap an untapped artifact or creature they control rather than pay that mana (summoning sickness does not matter: tapping for it is no {T} ability, CR 302.6). The taps pay
 * only for the generic mana of the waterbend cost, so no more than `amount` of them are used, and no more than the generic mana the total cost still has (CR 701.67b).
 *
 * The question and its answer are in `activate-waterbend.ts`; this file finds what may be tapped and whether the rest of the cost can still be paid, which the legality of the
 * ability (`costRefusal`) and the answer both ask. It does not import the activation code, so that code can import it.
 */
import type { ObjectId, SeatId } from '../ids';
import { patchObject } from '../state/ops';
import type { GameState } from '../state/types';
import { payableSources } from './mana-sources';
import { payCandidates } from './pay-options';
import { reduceGeneric } from './x-value';

const NUMERIC = /^[0-9]+$/;

/** The most artifacts and creatures that may be tapped: the generic mana of the waterbend cost, and no more than the total cost has (CR 701.67b). */
export function waterbendCap(amount: number, mana: readonly string[]): number {
  const generic = mana.filter((s) => NUMERIC.test(s)).reduce((n, s) => n + Number(s), 0);
  return Math.min(amount, generic);
}

/** The untapped artifacts and creatures `seat` controls (CR 701.67a), in the order the battlefield lists them. */
export function waterbendCandidates(state: GameState, seat: SeatId): ObjectId[] {
  return payCandidates(state, seat, 'waterbend').map((c) => c.object);
}

/** The mana left to pay once `taps` permanents paid for generic mana. */
export function manaAfterWaterbend(mana: readonly string[], taps: number): string[] {
  return reduceGeneric(mana, taps);
}

/** The state with the permanents tapped. */
export function tappedFor(state: GameState, objects: readonly ObjectId[]): GameState {
  return objects.reduce((s, id) => patchObject(s, id, { tapped: true }), state);
}

/**
 * The sets of permanents the activator could tap that leave a cost the mana can pay, the biggest first, each a prefix of the candidates that make no mana: tapping one that makes
 * mana pays one mana and loses at least one, so it never helps, and the empty set is the way to pay all in mana. `canPay` asks the payment planner about the state after the taps
 * and the mana left. Empty when the cost cannot be paid in any way.
 */
export function waterbendSets(
  state: GameState,
  seat: SeatId,
  cap: number,
  mana: readonly string[],
  canPay: (after: GameState, left: readonly string[]) => boolean,
): ObjectId[][] {
  const makers = new Set(payableSources(state, seat).map((s) => s.object));
  const free = waterbendCandidates(state, seat).filter((id) => !makers.has(id));
  const sets: ObjectId[][] = [];
  for (let k = Math.min(cap, free.length); k >= 0; k -= 1) {
    const set = free.slice(0, k);
    if (canPay(tappedFor(state, set), manaAfterWaterbend(mana, k))) sets.push(set);
  }
  return sets;
}
