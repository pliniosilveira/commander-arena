/** "Each player chooses war or peace" as a permanent enters (CR 614.12a, 101.4, 607.2d): the answers, gathered one player at a time. */
import type { SeatId } from '../ids';
import type { ChosenValues, GameState } from '../state/types';
import { apnapOrder } from './select';

/** The answers so far with `seat`'s added: "each player chooses war or peace" (CR 614.12a, 101.4). */
export function withPlayerOption(
  prior: ChosenValues | null | undefined,
  seat: SeatId,
  option: string,
): ChosenValues {
  return { playerOptions: { ...prior?.playerOptions, [seat]: option } };
}

/** The player still to be asked, in turn order from the active player (CR 101.4), or undefined when every player in the game has answered. */
export function nextPlayerToChoose(
  state: GameState,
  chosen: ChosenValues | null | undefined,
): SeatId | undefined {
  const waiting = state.seats.flatMap((s, i) =>
    s.hasLost || chosen?.playerOptions?.[i] !== undefined ? [] : [i],
  );
  return apnapOrder(state, waiting)[0];
}
