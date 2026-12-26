/**
 * The screen of a player who waits while the others decide on their opening hand (CR 103.5: in each round the players still to keep
 * declare in turn order, then the declared mulligans are taken together, so at a table of several people everyone but one waits). Pure:
 * it reads the view's `mulliganRound` and tells each seat's state.
 */
import type { GameView, SeatId } from '@commander-arena/engine';
import type { PlayerSeat } from '../../game/protocol';
import { midNameOf, seatNameOf } from '../../game/seat-name';

/** `mulligan`: declared a mulligan this round, taken once everyone still to keep has declared. */
export type OpeningState = 'kept' | 'deciding' | 'mulligan' | 'waiting';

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
  /** False while a player chooses the color of their commander (CR 903.4b), before the opening hands are drawn. */
  readonly dealt: boolean;
  /** Who the viewer waits for now, as a name. */
  readonly deciding: string;
}

/** The words of a row's state. */
export const OPENING_STATE_TEXT: Readonly<Record<OpeningState, string>> = {
  kept: 'kept',
  deciding: 'deciding',
  mulligan: 'takes a mulligan',
  waiting: 'waiting',
};

/**
 * Null unless the game has not begun (turn 0), nothing is asked of the viewer and the table has several people (`players`):
 * with the AI alone against one person the wait is too short to show. The rows go in turn order from the starting player and
 * leave out the players who have left the game; once every player has kept (the opening-hand actions, CR 103.6) all are kept.
 */
export function openingWait(
  view: GameView,
  players: readonly PlayerSeat[] | undefined,
): OpeningWait | null {
  if (players === undefined || view.result !== null || view.turn !== 0) return null;
  if (view.pending !== null || view.decidingSeat === null) return null;
  const deciding = view.decidingSeat;
  const count = view.seats.length;
  const order = Array.from({ length: count }, (_, i) => (view.activeSeat + i) % count).filter(
    (seat) => view.seats[seat]?.hasLost !== true,
  );
  if (!order.includes(deciding)) return null;
  const round = view.mulliganRound;
  const stateOf = (seat: SeatId): OpeningState => {
    if (seat === deciding) return 'deciding';
    if (round === undefined || round.kept.includes(seat)) return 'kept';
    return round.declared.includes(seat) ? 'mulligan' : 'waiting';
  };
  const nameOf = (seat: SeatId): string =>
    seat === view.viewer
      ? 'You'
      : (players.find((p) => p.seat === seat)?.name ?? seatNameOf(seat, view.viewer, count));
  const rows = order.map(
    (seat): OpeningRow => ({
      seat,
      name: nameOf(seat),
      mine: seat === view.viewer,
      state: stateOf(seat),
      mulligans: view.seats[seat]?.mulligans ?? 0,
    }),
  );
  const mine = rows.find((r) => r.mine)?.state ?? 'waiting';
  return {
    rows,
    mine,
    // The seat that is asked for a color is asked before any hand is drawn; no player can have kept by then.
    dealt: round === undefined || round.kept.length > 0 || view.seats.some((s) => s.handCount > 0),
    deciding:
      players.find((p) => p.seat === deciding)?.name ?? midNameOf(deciding, view.viewer, count),
  };
}
