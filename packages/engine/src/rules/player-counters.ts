/**
 * Poison and experience counters a player gets (CR 122.1, 704.5c): every getting goes through here, so that a replacement effect of a permanent the player controls, "If you
 * would get one or more counters, you get that many plus one of each of those kinds of counters instead" (`playerCountersPlus`, Winding Constrictor; CR 614.1a, 614.5), makes the
 * number more. Energy has its own file (`rules/energy.ts`, with the effects that only apply to energy); rad counters are gotten here too (`gainRadCounters`, re-exported by `rules/rad.ts`, which holds the rest of their rules).
 */
import type { SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { getSeat, patchSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { playerCountersPut } from './counter-bonus';

/** `seat` gets `amount` poison counters put by `by` (CR 122.1), plus the extra ones an effect gives (`playerCountersPut`); nothing for an amount of 0 or less. */
export function givePoisonCounters(
  state: GameState,
  seat: SeatId,
  amount: number,
  by: SeatId,
): { readonly state: GameState; readonly events: GameEvent[] } {
  if (amount <= 0) return { state, events: [] };
  const had = getSeat(state, seat).poison;
  const to = had + playerCountersPut(state, seat, 'poison', amount, by);
  return {
    state: patchSeat(state, seat, { poison: to }),
    events: [{ kind: 'poisonChanged', seat, from: had, to, by }],
  };
}

/** `seat` gets `amount` experience counters put by `by` (CR 122.1), plus the extra ones an effect gives (`playerCountersPut`); nothing for an amount of 0 or less. */
export function giveExperienceCounters(
  state: GameState,
  seat: SeatId,
  amount: number,
  by: SeatId,
): { readonly state: GameState; readonly events: GameEvent[] } {
  if (amount <= 0) return { state, events: [] };
  const had = getSeat(state, seat).experience ?? 0;
  const to = had + playerCountersPut(state, seat, 'experience', amount, by);
  return {
    state: patchSeat(state, seat, { experience: to }),
    events: [{ kind: 'experienceChanged', seat, from: had, to, by }],
  };
}

/** `seat` gets `amount` more rad counters put by `by` (CR 122.1i), plus the extra ones an effect gives (`playerCountersPut`); nothing for an amount of 0 or less. */
export function gainRadCounters(
  state: GameState,
  seat: SeatId,
  amount: number,
  by: SeatId,
): { readonly state: GameState; readonly events: GameEvent[] } {
  if (amount <= 0) return { state, events: [] };
  const had = getSeat(state, seat).rad ?? 0;
  // CR 614.1a (Winding Constrictor): "you get that many plus one of each of those kinds of counters instead".
  const to = had + playerCountersPut(state, seat, 'rad', amount, by);
  return {
    state: patchSeat(state, seat, { rad: to }),
    events: [{ kind: 'radChanged', seat, from: had, to, by }],
  };
}
