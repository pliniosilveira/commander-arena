/**
 * "If an opponent would begin an extra turn, that player skips that turn instead." (Trouble in Pairs; CR 614.10, 500.7, 604.1): the static ability `opponentsSkipExtraTurns` of a permanent
 * on the battlefield, and "If a player would begin an extra turn, that player skips that turn instead." (Gerrard's Hourglass Pendant), `playersSkipExtraTurns`, for every player.
 * `rules/flow.ts` asks as the next extra turn is about to begin.
 */

import type { StaticEffect } from '../ast/types';
import type { SeatId } from '../ids';
import { getSeat, setSeat } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';

/** Whether `obj` has the static ability `kind` after the layers (a permanent that lost its abilities has none). */
function hasStatic(state: GameState, obj: GameObject, kind: StaticEffect['kind']): boolean {
  return (
    mayHaveStatic(state, obj, kind) &&
    derive(state, obj).abilities.some((a) => a.kind === 'static' && a.static.kind === kind)
  );
}

/**
 * CR 614.10: whether an extra turn of `seat` that would begin is skipped, because a permanent whose controller is another player (an opponent of the controller, CR 102.2) has
 * `opponentsSkipExtraTurns`, or any permanent has `playersSkipExtraTurns`. Read from the abilities the permanents have after the layers, so a permanent that lost its abilities
 * skips nothing.
 */
export function extraTurnIsSkipped(state: GameState, seat: SeatId): boolean {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined) continue;
    if (hasStatic(state, obj, 'playersSkipExtraTurns')) return true;
    if (controllerOf(state, obj) === seat) continue;
    if (hasStatic(state, obj, 'opponentsSkipExtraTurns')) return true;
  }
  return false;
}

/**
 * CR 614.10, 504.1 (Wild Wasteland): whether the draw step of `seat`, the active player, is skipped, because a permanent they control has `skipsDrawStep`. Asked as the step is about to
 * begin (a step that has begun can no longer be skipped). Read from the abilities the permanents have after the layers.
 */
export function drawStepIsSkipped(state: GameState, seat: SeatId): boolean {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (hasStatic(state, obj, 'skipsDrawStep')) return true;
  }
  return false;
}

/**
 * CR 614.10 ("You skip your next two turns"): `seat` is about to begin a turn (an extra turn or its place in the turn order). When it still has turns to skip, one is counted off and the
 * turn does not begin: returns the new state and whether it was skipped.
 */
export function skipTurnIfOwed(
  state: GameState,
  seat: SeatId,
): { readonly state: GameState; readonly skipped: boolean } {
  const owed = getSeat(state, seat).turnsToSkip ?? 0;
  if (owed <= 0) return { state, skipped: false };
  const { turnsToSkip: _owed, ...rest } = getSeat(state, seat);
  return {
    state: setSeat(state, owed === 1 ? rest : { ...rest, turnsToSkip: owed - 1 }),
    skipped: true,
  };
}

/**
 * CR 614.10, 614.10a, 500.11 (Brine Elemental's "skips their next untap step"): the active player `seat` is about to begin their untap step. When they still have one to skip, one is
 * counted off and the step does not happen: returns the new state and whether it was skipped.
 */
export function skipUntapStepIfOwed(
  state: GameState,
  seat: SeatId,
): { readonly state: GameState; readonly skipped: boolean } {
  const owed = getSeat(state, seat).untapStepsToSkip ?? 0;
  if (owed <= 0) return { state, skipped: false };
  const { untapStepsToSkip: _owed, ...rest } = getSeat(state, seat);
  return {
    state: setSeat(state, owed === 1 ? rest : { ...rest, untapStepsToSkip: owed - 1 }),
    skipped: true,
  };
}
