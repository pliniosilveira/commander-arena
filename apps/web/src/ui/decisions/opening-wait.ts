/**
 * The screen of a player who waits while the others decide on their opening hand (the mulligans are asked in turn order, so at a
 * table of several people everyone but one waits). Pure: it reads the view and tells each seat's place in that order.
 */
import type { GameView, SeatId } from '@commander-arena/engine';
import type { PlayerSeat } from '../../game/protocol';
import { midNameOf, seatNameOf } from '../../game/seat-name';

export type OpeningState = 'kept' | 'deciding' | 'waiting';

export interface OpeningRow {
  readonly seat: SeatId;
  readonly name: string;
  readonly mine: boolean;
  readonly state: OpeningState;
  readonly mulligans: number;
}

export interface OpeningWait {
  readonly rows: readonly OpeningRow[];
  readonly mine: OpeningState;
  /** Who the viewer waits for now, as a name. */
  readonly deciding: string;
}

/**
 * Null unless the game has not begun (turn 0), nothing is asked of the viewer and the table has several people (`players`):
 * with the AI alone against one person the wait is too short to show. The seats before the one deciding, from the starting
 * player on, have kept; the ones after it wait their turn.
 */
export function openingWait(
  view: GameView,
  players: readonly PlayerSeat[] | undefined,
): OpeningWait | null {
  if (players === undefined || view.result !== null || view.turn !== 0) return null;
  if (view.pending !== null || view.decidingSeat === null) return null;
  const count = view.seats.length;
  const order = Array.from({ length: count }, (_, i) => (view.activeSeat + i) % count);
  const at = order.indexOf(view.decidingSeat);
  if (at < 0) return null;
  const nameOf = (seat: SeatId): string =>
    seat === view.viewer
      ? 'You'
      : (players.find((p) => p.seat === seat)?.name ?? seatNameOf(seat, view.viewer, count));
  const rows = order.map(
    (seat, i): OpeningRow => ({
      seat,
      name: nameOf(seat),
      mine: seat === view.viewer,
      state: i < at ? 'kept' : i === at ? 'deciding' : 'waiting',
      mulligans: view.seats[seat]?.mulligans ?? 0,
    }),
  );
  const mine = rows.find((r) => r.mine)?.state ?? 'waiting';
  const deciding =
    players.find((p) => p.seat === view.decidingSeat)?.name ??
    midNameOf(view.decidingSeat, view.viewer, count);
  return { rows, mine, deciding };
}
