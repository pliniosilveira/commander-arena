/**
 * The colour of a player: yours, or one per opponent in the order their mats sit on the table
 * (`TableBoard.tsx`). The mats and the panels (turn, stack, log) read it, so an opponent has one
 * colour everywhere. `data-seat-tone` sets `--opponent` to that colour (`styles.css`).
 */
import type { SeatId } from '@commander-arena/engine';

export type SeatTone = 'me' | 'opp1' | 'opp2' | 'opp3';

const OPPONENT_TONES: readonly SeatTone[] = ['opp1', 'opp2', 'opp3'];

export function seatTone(
  view: {
    readonly viewer: SeatId;
    readonly seats: readonly { readonly id: SeatId; readonly hasLost: boolean }[];
  },
  seat: SeatId,
): SeatTone {
  if (seat === view.viewer) return 'me';
  // An opponent keeps their place and colour for the whole game, also after they lost.
  const opponents = view.seats.filter((s) => s.id !== view.viewer);
  return OPPONENT_TONES[opponents.findIndex((s) => s.id === seat)] ?? 'opp1';
}
