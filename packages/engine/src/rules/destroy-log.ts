/**
 * The permanents a spell or ability destroyed this turn (`TurnLog.destroyed`; CR 701.8a, 608.2): written by the `destroy` effect as it destroys them, read by the condition
 * `destroyedThisTurn` (Cobra Trap: "if a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled").
 */
import type { Condition } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';

/** Records each permanent of `ids` still on the battlefield as destroyed by a spell or ability `by` controls, as it is now (before it moves). */
export function logDestroyed(state: GameState, ids: readonly ObjectId[], by: SeatId): GameState {
  const entries = ids.flatMap((id) => {
    const obj = state.objects[id];
    if (obj?.zone !== 'battlefield') return [];
    return [{ controller: controllerOf(state, obj), types: derive(state, obj).types, by }];
  });
  if (entries.length === 0) return state;
  return {
    ...state,
    turnLog: { ...state.turnLog, destroyed: [...(state.turnLog.destroyed ?? []), ...entries] },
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
