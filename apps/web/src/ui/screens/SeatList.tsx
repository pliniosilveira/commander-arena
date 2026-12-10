/**
 * The seats of a multiplayer table (SPEC 4.5, issue 753 step 3), the same on the host's lobby and a guest's page: every seat in turn
 * order with its player, deck, connection and readiness, then the friends without a seat (joining, dropped, gone). The host's page
 * passes `controls` to move seats, change an AI's deck and remove players; a guest's page passes `onChangeDeck` for its own seat.
 */
import type { LobbyInfo, LobbySeat } from '../../net/wire';
import { seatName, seatStateText } from './join-model';
import './lobby.css';

export interface SeatControls {
  readonly onMove: (key: string, delta: -1 | 1) => void;
  readonly onRemove: (seat: LobbySeat) => void;
  /** The host's own deck, or an AI's. */
  readonly onChangeDeck: (seat: LobbySeat) => void;
}

const TEST_ID: Record<LobbySeat['kind'], string> = {
  host: 'lobby-host',
  guest: 'lobby-guest',
  ai: 'lobby-ai',
};

function readyText(seat: LobbySeat): string | null {
  if (seat.kind === 'ai') return null;
  if (seat.kind === 'host') return seat.deck === null ? 'No deck yet' : null;
  if (seat.deck === null) return 'Choosing a deck…';
  return seat.ready ? 'Ready' : 'Not ready';
}

function SeatRow({
  seat,
  index,
  count,
  controls,
  onChangeDeck,
}: {
  seat: LobbySeat;
  /** Its place in turn order, or null for a friend without a seat. */
  index: number | null;
  count: number;
  controls: SeatControls | null;
  onChangeDeck: (() => void) | null;
}) {
  const ready = readyText(seat);
  const name = seatName(seat);
  const movable = controls !== null && index !== null && seat.kind !== 'host';
  return (
    <li
      className="lobby-seat"
      data-kind={seat.kind}
      data-state={seat.state}
      data-ready={seat.ready}
      data-testid={TEST_ID[seat.kind]}
    >
      <span className="lobby-seat-num" aria-hidden={index === null}>
        {index === null ? '·' : index + 1}
      </span>
      <span className="lobby-seat-main">
        <span className="lobby-seat-name">
          {name}
          {seat.you === true && <span className="lobby-you"> (you)</span>}
        </span>
        <span className="lobby-seat-deck">
          {seat.kind === 'ai' ? 'AI player' : (seat.deck ?? 'No deck yet')}
        </span>
      </span>
      <span className="lobby-seat-side">
        <span className="lobby-seat-state" data-testid="seat-state">
          <span className="lobby-dot" aria-hidden="true" />
          {seatStateText(seat)}
        </span>
        {ready !== null && (
          <span className="lobby-seat-ready" data-ready={seat.ready}>
            {ready}
          </span>
        )}
      </span>
      {(movable || controls !== null || onChangeDeck !== null) && (
        <span className="lobby-seat-tools">
          {movable && (
            <>
              <button
                type="button"
                className="lobby-icon-btn"
                aria-label={`Move ${name} earlier`}
                disabled={index === 1}
                onClick={() => controls.onMove(seat.key, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="lobby-icon-btn"
                aria-label={`Move ${name} later`}
                disabled={index === count - 1}
                onClick={() => controls.onMove(seat.key, 1)}
              >
                ↓
              </button>
            </>
          )}
          {controls !== null && seat.kind !== 'guest' && (
            <button type="button" className="scr-link" onClick={() => controls.onChangeDeck(seat)}>
              {seat.kind === 'host' && seat.deck === null ? 'Choose your deck' : 'Change deck'}
            </button>
          )}
          {controls !== null && seat.kind !== 'host' && (
            <button
              type="button"
              className="scr-link lobby-remove"
              aria-label={`Remove ${name}`}
              onClick={() => controls.onRemove(seat)}
            >
              Remove
            </button>
          )}
          {onChangeDeck !== null && (
            <button type="button" className="scr-link" onClick={onChangeDeck}>
              Change deck
            </button>
          )}
        </span>
      )}
    </li>
  );
}

export function SeatList({
  lobby,
  controls = null,
  onChangeOwnDeck = null,
}: {
  lobby: LobbyInfo;
  controls?: SeatControls | null;
  onChangeOwnDeck?: (() => void) | null;
}) {
  const count = lobby.seats.length;
  return (
    <>
      <ol className="lobby-seats" data-testid="lobby-players" aria-label="Seats in turn order">
        {lobby.seats.map((seat, index) => (
          <SeatRow
            key={seat.key}
            seat={seat}
            index={index}
            count={count}
            controls={controls}
            onChangeDeck={seat.you === true ? onChangeOwnDeck : null}
          />
        ))}
      </ol>
      {lobby.others.length > 0 && (
        <>
          <h3 className="lobby-sub">Also at the table</h3>
          <ul className="lobby-seats lobby-others" aria-label="Friends without a seat">
            {lobby.others.map((seat) => (
              <SeatRow
                key={seat.key}
                seat={seat}
                index={null}
                count={count}
                controls={controls}
                onChangeDeck={null}
              />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
