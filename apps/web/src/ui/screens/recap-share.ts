/**
 * The recap for someone who was not in the game (issue 1222): what the shared picture and the copied text say. No seat is "you" in
 * it, and nothing of a hand is in it.
 */
import type { GameView, SeatId } from '@commander-arena/engine';
import type { Snapshot } from '../../game/protocol';
import type { GameRecap } from '../../game/recap-types';
import { NO_VIEWER, seatNameOf } from '../../game/seat-name';
import { outcomeFor, ownResult } from './game-over-model';
import { momentText, type Reader, recapTurnLabel } from './recap-model';

export const SITE = 'commander-arena.party';

export interface ShareSeat {
  readonly seat: SeatId;
  readonly name: string;
  /** "Tymna the Weaver and Thrasios, Triton Hero"; empty when the seat has none. */
  readonly commanders: string;
  /** "won with 11 life", "out in turn 9" or "31 life". */
  readonly status: string;
}

export interface ShareRecap {
  /** "White Knights lost in turn 25". */
  readonly title: string;
  readonly seats: readonly ShareSeat[];
  readonly moments: readonly { readonly when: string; readonly text: string }[];
}

export function shareRecap(
  recap: GameRecap,
  view: GameView,
  playOn?: Snapshot['playOn'],
): ShareRecap {
  const reader: Reader = { viewer: NO_VIEWER, seatCount: view.seats.length };
  const name = (seat: SeatId) => seatNameOf(seat, NO_VIEWER, reader.seatCount);
  const roundOfTurn = (turn: number) => recap.turns.find((t) => t.turn === turn)?.round ?? 0;
  const inTurn = (round: number) => (round === 0 ? 'before the first turn' : `in turn ${round}`);
  const outs = new Map(
    recap.markers.flatMap((m) => (m.kind === 'out' ? [[m.seat, roundOfTurn(m.turn)]] : [])),
  );
  const last = recap.turns.at(-1);
  // A player who left a game that goes on does not know its winner: `view.result` only names one to say they lost.
  const alive = view.seats.filter((s) => !s.hasLost);
  const winner = alive.length === 1 ? alive[0]?.id : undefined;
  const outcome =
    view.result === null
      ? 'lose'
      : outcomeFor(ownResult(view.result, view.viewer, playOn), view.viewer);
  const end = outs.get(view.viewer) ?? last?.round ?? 0;
  return {
    title:
      outcome === 'draw'
        ? `A draw ${inTurn(last?.round ?? 0)}`
        : `${name(view.viewer)} ${outcome === 'win' ? 'won' : 'lost'} ${inTurn(outcome === 'win' ? (last?.round ?? 0) : end)}`,
    seats: view.seats.map((s) => {
      const out = outs.get(s.id);
      const life = last?.life[s.id] ?? s.life;
      return {
        seat: s.id,
        name: name(s.id),
        commanders: (recap.stats[s.id]?.commanders ?? []).join(' and '),
        status:
          out !== undefined
            ? `out ${inTurn(out)}`
            : s.id === winner
              ? `won with ${life} life`
              : `${life} life`,
      };
    }),
    moments: recap.moments.map((m) => {
      const turn = recap.turns.find((t) => t.turn === m.turn);
      return {
        when: turn === undefined ? '' : recapTurnLabel(turn, reader),
        text: momentText(m, reader),
      };
    }),
  };
}

/** The summary to paste in a chat. */
export function shareText({ title, seats, moments }: ShareRecap): string {
  const lines = [
    `${title}.`,
    '',
    ...seats.map(
      (s) => `- ${s.name}${s.commanders === '' ? '' : ` (${s.commanders})`}: ${s.status}`,
    ),
  ];
  if (moments.length > 0) {
    lines.push('', 'Key moments', ...moments.map((m) => `- ${m.when}: ${m.text}`));
  }
  return [...lines, '', `Played on Commander Arena, ${SITE}`].join('\n');
}
