/**
 * Flipping a coin (CR 705). The result is a draw of the seeded generator of the game state (SPEC 4.2: all randomness comes from there), so a replay of the same actions from the
 * same seed flips the same coins.
 */
import type { SeatId } from '../ids';
import { nextInt } from '../rng';
import type { GameEvent } from '../state/events';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/**
 * CR 705.2: `seat` flips a coin after calling `call`. The coin has two equally likely sides (CR 705.1), so the result is one uniform draw of `nextInt` (no modulo bias): 0 is heads,
 * 1 is tails. The player wins the flip when the call matches the result and loses it otherwise; only the player who flips wins or loses (CR 705.2). The call is made before the draw
 * and does not change it, so every call has the same chance.
 */
export function flipCoin(
  state: GameState,
  seat: SeatId,
  call: 'heads' | 'tails' | null,
): {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly won: boolean;
  readonly heads: boolean;
} {
  const [index, rng] = nextInt(state.rng, 2);
  const result = index === 0 ? 'heads' : 'tails';
  // CR 705.2: a flip with no call (Ral Zarek's "flip five coins") is neither won nor lost.
  const won = call !== null && call === result;
  return {
    state: { ...state, rng },
    events: [{ kind: 'coinFlipped', seat, call, result, won: call === null ? null : won }],
    won,
    heads: result === 'heads',
  };
}

/**
 * CR 705.3, 614.1a, 614.5 (Krark's Thumb): `seat` flips a coin, each `coinFlipTwice` replacement effect of its permanents doubling the coins flipped (each applies once, so n of them
 * flip 2^n) and all but one result ignored. The kept result is a won flip when any coin won, so the player ignores the worse results; an ignored flip is not won or lost, so only
 * the kept one is an event.
 */
export function flipCoinReplaced(
  state: GameState,
  seat: SeatId,
  call: 'heads' | 'tails' | null,
): {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
  readonly won: boolean;
  readonly heads: boolean;
} {
  let doublings = 0;
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    for (const ability of derive(state, obj).abilities) {
      if (ability.kind === 'replacement' && ability.replacement.kind === 'coinFlipTwice') {
        doublings += 1;
      }
    }
  }
  let current = state;
  let kept: ReturnType<typeof flipCoin> | undefined;
  for (let i = 0; i < 2 ** doublings; i += 1) {
    const flipped = flipCoin(current, seat, call);
    current = flipped.state;
    // With no call the heads are the better result (Ral Zarek counts them).
    if (
      kept === undefined ||
      (flipped.won && !kept.won) ||
      (call === null && flipped.heads && !kept.heads)
    )
      kept = flipped;
  }
  if (kept === undefined) return flipCoin(state, seat, call);
  return { state: current, events: kept.events, won: kept.won, heads: kept.heads };
}
