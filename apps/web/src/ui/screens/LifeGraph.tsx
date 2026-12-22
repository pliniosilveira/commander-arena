/**
 * The life graph of the recap (issue 1222): one line for each player, told apart by colour and dashes, with markers. The turn slider under it is
 * the way in for the keyboard and for touch; the pointer over the graph moves it too. Plain SVG, stretched to the space there is, so
 * everything with a shape of its own (the text, the markers, the dots) is HTML placed over it in percentages.
 */
import { type PointerEvent, useMemo, useState } from 'react';
import type { GameRecap, RecapMarker } from '../../game/recap-types';
import type { SeatTone } from '../board/seat-tone';
import {
  lifeColumn,
  lifeScale,
  MARKER_NAMES,
  MARKER_SIGNS,
  momentText,
  type Reader,
  readout,
  readoutText,
  recapTurnLabel,
} from './recap-model';

/** One for each player in seat order from the reader's, in pixels: a line is known without its colour. */
const DASHES = [undefined, '7 4', '2 4', '10 3 2 3'];

interface LifeGraphProps {
  readonly recap: GameRecap;
  readonly reader: Reader;
  readonly toneOf: (seat: number) => SeatTone;
  readonly onOpenLog: (marker: RecapMarker) => void;
}

export function LifeGraph({ recap, reader, toneOf, onOpenLog }: LifeGraphProps) {
  const { turns, markers } = recap;
  const last = turns.length - 1;
  const [picked, setPicked] = useState(last);
  const index = Math.min(picked, last);
  const scale = useMemo(() => lifeScale(turns), [turns]);
  const x = (i: number) => (last === 0 ? 50 : (i / last) * 100);
  const y = (life: number) => (1 - scale.at(life)) * 100;
  const turn = turns[index];
  const seats = readout(recap, index, reader);
  const dash = (seat: number) =>
    DASHES[((seat - reader.viewer + reader.seatCount) % reader.seatCount) % DASHES.length];
  // About ten labels fit: the first turn of a round says its number.
  const rounds = turns.flatMap((t, i) =>
    t.turn > 0 && t.round !== turns[i - 1]?.round ? [{ round: t.round, i }] : [],
  );
  const every = Math.max(1, Math.ceil(rounds.length / 10));

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    const at = Math.round(((e.clientX - box.left) / box.width) * last);
    setPicked(Math.min(last, Math.max(0, at)));
  };

  const here = markers.filter((m) => m.turn === turn?.turn);
  const stacked = new Map<string, number>();

  return (
    <div className="recap-graph">
      <div className="recap-plot-wrap">
        {scale.ticks.map((t) => (
          <span className="recap-tick" key={t} style={{ top: `${y(t)}%` }} aria-hidden="true">
            {t}
          </span>
        ))}
        <div
          className="recap-plot"
          data-testid="life-graph"
          onPointerMove={follow}
          onPointerDown={follow}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {scale.ticks.map((t) => (
              <line
                key={t}
                className={t === scale.knee ? 'recap-grid recap-knee' : 'recap-grid'}
                x1="0"
                x2="100"
                y1={y(t)}
                y2={y(t)}
              />
            ))}
            <line className="recap-now" x1={x(index)} x2={x(index)} y1="0" y2="100" />
            {recap.stats.map(({ seat }) => (
              <polyline
                key={seat}
                className="recap-line"
                data-seat-tone={toneOf(seat)}
                strokeDasharray={dash(seat)}
                points={turns
                  .flatMap((t, i) => {
                    const life = t.life[seat] ?? null;
                    return life === null ? [] : [`${x(i)},${y(life)}`];
                  })
                  .join(' ')}
              />
            ))}
          </svg>
          {seats.map(({ seat, life }) =>
            life === null ? null : (
              <span
                key={seat}
                className="recap-dot"
                data-seat-tone={toneOf(seat)}
                style={{ left: `${x(index)}%`, top: `${y(life)}%` }}
              />
            ),
          )}
          {markers.map((m) => {
            const i = turns.findIndex((t) => t.turn === m.turn);
            const life = turns[i]?.life[m.seat] ?? 0;
            // Markers of one player in one turn stand on each other.
            const key = `${m.turn}:${m.seat}`;
            const nth = stacked.get(key) ?? 0;
            stacked.set(key, nth + 1);
            return (
              <button
                type="button"
                key={`${m.kind}:${m.action}:${m.seat}`}
                className="recap-marker"
                data-kind={m.kind}
                data-seat-tone={toneOf(m.seat)}
                style={{
                  left: `${x(i)}%`,
                  top: `calc(${y(life)}% ${y(life) < 25 ? '+' : '-'} ${16 + nth * 22}px)`,
                }}
                title={momentText(m, reader)}
                aria-label={`${momentText(m, reader)} Show it in the log`}
                onClick={() => onOpenLog(m)}
              >
                {MARKER_SIGNS[m.kind]}
              </button>
            );
          })}
        </div>
      </div>
      <div className="recap-rounds" aria-hidden="true">
        {rounds
          .filter((_, n) => n % every === 0)
          .map(({ round, i }) => (
            <span key={round} style={{ left: `${x(i)}%` }}>
              {round}
            </span>
          ))}
      </div>
      <input
        type="range"
        className="recap-slider"
        aria-label="Turn"
        min={0}
        max={last}
        value={index}
        aria-valuetext={readoutText(recap, index, reader)}
        onChange={(e) => setPicked(Number(e.target.value))}
      />
      <div className="recap-readout" data-testid="recap-readout">
        <strong>{turn === undefined ? '' : recapTurnLabel(turn, reader)}</strong>
        <ul>
          {seats.map((s) => (
            <li key={s.seat} data-seat-tone={toneOf(s.seat)}>
              <svg className="recap-key" viewBox="0 0 28 6" aria-hidden="true">
                <line
                  className="recap-line"
                  x1="0"
                  x2="28"
                  y1="3"
                  y2="3"
                  strokeDasharray={dash(s.seat)}
                />
              </svg>
              <span>
                {s.name} <b>{s.life ?? 'out'}</b>
                {s.change !== null && <small> {s.change}</small>}
              </span>
            </li>
          ))}
        </ul>
        {here.length > 0 && (
          <ul>
            {here.map((m) => (
              <li key={`${m.kind}:${m.action}:${m.seat}`}>
                <span className="recap-sign" aria-hidden="true">
                  {MARKER_SIGNS[m.kind]}
                </span>
                <span>{momentText(m, reader)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="recap-legend">
        {[...new Set(markers.map((m) => m.kind))].map((kind) => (
          <span key={kind}>
            <span aria-hidden="true">{MARKER_SIGNS[kind]}</span> {MARKER_NAMES[kind]}
          </span>
        ))}
      </p>
      <details className="recap-details">
        <summary>Life totals as a table</summary>
        <div className="recap-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Turn</th>
                {recap.stats.map(({ seat }) => (
                  <th scope="col" key={seat}>
                    {lifeColumn(seat, reader)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {turns.map((t) => (
                <tr key={t.turn}>
                  <th scope="row">{recapTurnLabel(t, reader)}</th>
                  {t.life.map((life, seat) => (
                    // A column is a seat, which never moves.
                    // biome-ignore lint/suspicious/noArrayIndexKey: the index is the seat
                    <td key={seat}>{life ?? 'out'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
