/**
 * The permanents a spell or ability destroyed this turn (`TurnLog.destroyed`; CR 701.8a, 608.2): written by the `destroy` effect as it destroys them, read by the condition
 * `destroyedThisTurn` (Cobra Trap: "if a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled").
 */
import type { Condition } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/**
 * Records in `state` that `id`, as it was in `before` (on the battlefield, before it moved), was destroyed by a spell or ability `by` controls. Called as the permanent really dies, so a
 * destruction a replacement turned into another event is never logged (CR 614.1).
 */
export function logDestroyed(
  state: GameState,
  before: GameState,
  id: ObjectId,
  by: SeatId,
): GameState {
  const obj = before.objects[id];
  if (obj?.zone !== 'battlefield') return state;
  const entry = { controller: controllerOf(before, obj), types: derive(before, obj).types, by };
  return {
    ...state,
    turnLog: { ...state.turnLog, destroyed: [...(state.turnLog.destroyed ?? []), entry] },
  };
}

/**
 * CR 701.8a, 102.3: a permanent `seat` controlled was destroyed this turn by a spell or ability an opponent of `seat` controlled (in a game without teams every other player is one, a player
 * who has left the game since included), whose card types as it was destroyed include every one of `types` and none of `notTypes`. Lethal damage destroys by a state-based action
 * (CR 701.8b, 704.5g), not by a spell or ability, and is not in the log.
 */
export function destroyedThisTurnHolds(
  state: GameState,
  seat: SeatId,
  condition: Extract<Condition, { kind: 'destroyedThisTurn' }>,
): boolean {
  return (state.turnLog.destroyed ?? []).some(
    (e) =>
      e.controller === seat &&
      e.by !== seat &&
      (condition.types ?? []).every((t) => e.types.includes(t)) &&
      !(condition.notTypes ?? []).some((t) => e.types.includes(t)),
  );
}
