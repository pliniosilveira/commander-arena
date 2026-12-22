/** The recap of an ended game (issue 1222): the life graph, the key moments, the numbers of each player and how your own deck did. */
import type { GameView } from '@commander-arena/engine';
import type { Snapshot } from '../../game/protocol';
import type { GameRecap, RecapMoment } from '../../game/recap-types';
import { seatNameOf } from '../../game/seat-name';
import { seatTone } from '../board/seat-tone';
import { LifeGraph } from './LifeGraph';
import { RecapShare } from './RecapShare';
import { deckLines, momentText, type Reader, recapTurnLabel, statRows } from './recap-model';
import './recap.css';

interface RecapProps {
  readonly recap: GameRecap;
  readonly view: GameView;
  /** What became of a game the player left (`Snapshot.playOn`). */
  readonly playOn?: Snapshot['playOn'];
  /** Shows the log at the line of a moment. */
  readonly onOpenLog: (moment: RecapMoment) => void;
}

export function Recap({ recap, view, playOn, onOpenLog }: RecapProps) {
  const reader: Reader = { viewer: view.viewer, seatCount: view.seats.length };
  return (
    <section className="recap" id="game-recap" aria-label="Game recap">
      <h3>Life totals</h3>
      <LifeGraph
        recap={recap}
        reader={reader}
        toneOf={(seat) => seatTone(view, seat)}
        onOpenLog={onOpenLog}
      />

      {recap.moments.length > 0 && (
        <>
          <h3>Key moments</h3>
          <ul className="recap-moments">
            {recap.moments.map((m) => {
              const turn = recap.turns.find((t) => t.turn === m.turn);
              return (
                <li key={`${m.kind}:${m.action}:${m.seat}`}>
                  <button type="button" onClick={() => onOpenLog(m)}>
                    <small>{turn === undefined ? '' : recapTurnLabel(turn, reader)}</small>
                    <span>{momentText(m, reader)}</span>
                    <span className="recap-go">See in the log</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <h3>Numbers</h3>
      <div className="recap-scroll">
        <table data-testid="recap-stats">
          <thead>
            <tr>
              <td />
              {recap.stats.map(({ seat }) => (
                <th scope="col" key={seat}>
                  {seatNameOf(seat, reader.viewer, reader.seatCount)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {statRows(recap.stats, reader).map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {row.cells.map((cell, seat) => (
                  // A column is a seat, which never moves.
                  // biome-ignore lint/suspicious/noArrayIndexKey: the index is the seat
                  <td key={seat}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>How your deck did</h3>
      <dl className="recap-deck">
        {deckLines(recap).map((line) => (
          <div key={line.label}>
            <dt>{line.label}</dt>
            <dd>{line.text}</dd>
          </div>
        ))}
      </dl>

      <h3>Share</h3>
      <RecapShare recap={recap} view={view} playOn={playOn} />
    </section>
  );
}
