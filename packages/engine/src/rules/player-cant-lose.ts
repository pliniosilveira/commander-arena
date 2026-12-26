/** What `playerCantLose` locks (CR 101.2, Everybody Lives!); a module of its own, with no rules imports, so that the loss checks can read it. */
import type { SeatId } from '../ids';
import type { GameState } from '../state/types';

/** Whether an effect of this turn says this player can't lose life, can't lose the game or can't win it (`playerCantLose`, CR 101.2). */
export function hasCantLose(
  state: GameState,
  seat: SeatId,
  what: 'life' | 'game' | 'win',
): boolean {
  return state.continuousEffects.some(
    (effect) =>
      effect.change.kind === 'playerCantLose' &&
      effect.change.what.includes(what) &&
      (effect.players ?? []).includes(seat),
  );
}
