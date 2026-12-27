/**
 * Control of another player for their next turn (CR 723.1): `GameState.turnControls` holds the effects waiting for each player's next turn, `TurnState.controlledBy` the player who
 * controls the active player during this one. Only control of the decisions changes (CR 723.3): every object keeps its controller and the controlled player stays the active player.
 *
 * The one place the control acts is `setPending` (rules/set-pending.ts): a decision of the controlled player is asked of the controller with `onBehalfOf` (CR 723.5) and the answer is
 * taken as the controlled player's (`applyAction`), so costs are paid with their resources (CR 723.5a). What the controlled player may see the controller sees too (CR 723.4: view.ts,
 * determinize.ts). A controller who has left the game controls nobody (CR 800.4a), and a controlled player may still concede (CR 723.6).
 */
import type { SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';

/** CR 723.1a: the player `seat` is under, the last effect created winning (it replaces the one waiting). A player who gives themselves control makes their own choices (CR 723.9). */
export function addTurnControl(
  state: GameState,
  seat: SeatId,
  by: SeatId,
  thenExtraTurn = false,
): GameState {
  const others = (state.turnControls ?? []).filter((c) => c.seat !== seat);
  // CR 723.1a overwrites who controls; the extra turns the earlier effects give are still taken.
  const before = state.turnControls?.find((c) => c.seat === seat)?.extraTurns ?? 0;
  const extraTurns = before + (thenExtraTurn ? 1 : 0);
  return {
    ...state,
    turnControls: [...others, { seat, by, ...(extraTurns === 0 ? {} : { extraTurns }) }],
  };
}

/**
 * CR 723.1, 723.1b: what `seat`'s turn, which is beginning, is controlled by; the waiting effect is used up. A skipped turn never gets here, so the effect waits for the next turn the
 * player takes. Null when nothing controls it: no effect waits, the controller has left (CR 800.4a), or the player controls themselves.
 */
export function takeTurnControl(
  state: GameState,
  seat: SeatId,
): { readonly state: GameState; readonly by: SeatId | null } {
  const found = state.turnControls?.find((c) => c.seat === seat);
  if (found === undefined) return { state, by: null };
  const rest = (state.turnControls ?? []).filter((c) => c !== found);
  const { turnControls: _taken, ...without } = state;
  let next: GameState = rest.length === 0 ? without : { ...without, turnControls: rest };
  // CR 500.7 (Emrakul): the extra turns come after this one, the controlled player's own; they are made as it begins, so a turn skipped makes none.
  if (found.extraTurns !== undefined) {
    const turns = Array.from({ length: found.extraTurns }, () => seat);
    next = { ...next, extraTurns: [...(next.extraTurns ?? []), ...turns] };
  }
  const by = found.by === seat || getSeat(state, found.by).hasLost ? null : found.by;
  return { state: next, by };
}

/** The player who makes the choices of `seat` now (CR 723.1, 723.5), or null when `seat` makes their own. */
export function turnControllerOf(state: GameState, seat: SeatId): SeatId | null {
  const by = state.turn.controlledBy;
  if (by === undefined || state.turn.activeSeat !== seat || getSeat(state, by).hasLost) return null;
  return by;
}

/** The player `viewer` controls now (CR 723.4: they see what that player sees), or null. */
export function controlledBySeat(state: GameState, viewer: SeatId): SeatId | null {
  const seat = state.turn.activeSeat;
  return turnControllerOf(state, seat) === viewer ? seat : null;
}
