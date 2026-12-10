/**
 * The words of the action bar's status line while the player waits on the game (D-174): who is
 * deciding, and whether Claude is planning for them. Pure, tested.
 *
 * The page cannot see the AI decide; it knows three things. `thinking`: its request to the Worker has
 * lasted `THINKING_DELAY_MS` (`thinking.ts`), so a quick answer never flickers a line. `deciding`: the
 * seat the host last reported deciding during that request (`GameClient.setDecidingListener`).
 * `planning`: a call to Claude is in flight (the session, as the Claude badge shows it), which is shown
 * at once, since a call to Claude always takes a while.
 */
import type { GameView, SeatId } from '@commander-arena/engine';
import type { PlayerSeat } from '../../game/protocol';
import { midNameOf, seatNameOf } from '../../game/seat-name';
import type { BarModel } from './model';

export interface WaitingInput {
  /** The view on screen (it may be the one the player just answered). */
  readonly view: GameView;
  /** The request to the Worker has lasted long enough to say so. */
  readonly thinking: boolean;
  /** A call to Claude is in flight. */
  readonly planning: boolean;
  /** The AI seat the host reported deciding, or null. */
  readonly deciding: SeatId | null;
  /** The human seats of a table of several humans (`Snapshot.players`, issue 753); absent with one human. */
  readonly players?: readonly PlayerSeat[];
}

/**
 * The other human the view waits on, at a table of several humans: their name, else the seat's usual one. Said at
 * once, with no request in flight: the game is waiting on another page, and that can take a while.
 */
function waitingHuman(input: WaitingInput): string | null {
  const { view, players } = input;
  const seat = view.decidingSeat;
  if (players === undefined || seat === null || seat === view.viewer || view.result !== null) {
    return null;
  }
  const player = players.find((p) => p.seat === seat);
  if (player === undefined) return null;
  const name = player.name ?? midNameOf(seat, view.viewer, view.seats.length);
  // A guest whose connection dropped (the bar adds the dots).
  return player.away === true ? `${name} (reconnecting)` : name;
}

/** The AI seat to name: the one the host reported, else the one the view says decides, else none. */
function decidingSeat(input: WaitingInput): SeatId | null {
  const { view, deciding } = input;
  if (deciding !== null && deciding !== view.viewer) return deciding;
  const seat = view.decidingSeat;
  return seat !== null && seat !== view.viewer ? seat : null;
}

/**
 * "Opponent 2: Claude is planning", "Waiting for Opponent 2", "Waiting for the opponent", "Waiting
 * for opponents" or, for another human at the table, "Waiting for Ana", without the ellipsis (the bar
 * draws it as animated dots). Null when there is nothing to say.
 */
export function waitingStatus(input: WaitingInput): string | null {
  const human = waitingHuman(input);
  if (human !== null) return `Waiting for ${human}`;
  const { view, thinking, planning } = input;
  if (!thinking && !planning) return null;
  const seats = view.seats.length;
  const seat = decidingSeat(input);
  if (planning) {
    return seat === null
      ? 'Claude is planning'
      : `${seatNameOf(seat, view.viewer, seats)}: Claude is planning`;
  }
  if (seat !== null) return `Waiting for ${midNameOf(seat, view.viewer, seats)}`;
  return seats > 2 ? 'Waiting for opponents' : 'Waiting for the opponent';
}

/** The bar with every button disabled: the player's answer is sent and the game has not replied yet. */
export function lockedBar(bar: BarModel): BarModel {
  return {
    ...bar,
    buttons: bar.buttons.map((b) => ({ ...b, disabled: true })),
    cancel: bar.cancel === null ? null : { ...bar.cancel, disabled: true },
  };
}
