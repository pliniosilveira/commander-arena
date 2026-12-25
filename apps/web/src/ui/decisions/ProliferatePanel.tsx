import type { ChoosePermanentDecision, GameView } from '@commander-arena/engine';
import { useHoverProps } from './hover';
import { nameOf, objectIndex } from './lookup';
import { permanentLabels, togglePermanent } from './permanents';
import {
  PROLIFERATE_HELP,
  PROLIFERATE_TITLE,
  poisonChipLabel,
  proliferateAll,
  proliferateChipLabel,
  proliferateMine,
  proliferatePlayers,
  togglePlayer,
} from './permanents-angels';
import type { UiState } from './ui-state';

/**
 * The question of proliferate (CR 701.34a, D-149): "choose any number of permanents and/or players with counters on them, then give each
 * another counter of each kind already there". Every permanent with a counter (anyone's, with its counters and whose it is) and every
 * player with poison counters is a chip; any number may be chosen, and Confirm (in the bar) works with none. "Choose all", "All mine" and
 * "Choose none" are the quick picks. It is a dock panel, not a dialog, so the permanents and players on the table stay clickable.
 */
export function ProliferatePanel({
  d,
  view,
  ui,
  update,
}: {
  d: ChoosePermanentDecision;
  view: GameView;
  ui: UiState;
  update: (change: (ui: UiState) => UiState) => void;
}) {
  const index = objectIndex(view);
  const labels = permanentLabels(d.legal, index);
  const hoverProps = useHoverProps();
  const players = proliferatePlayers(d);
  const source = index.get(d.source);
  return (
    <section className="dec-panel dec-permanents" aria-label="Proliferate">
      <h3 className="dec-panel-title">{PROLIFERATE_TITLE}</h3>
      {source === undefined || source.oracleText === '' ? null : (
        <p className="dec-source-text" title={source.oracleText}>
          {nameOf(index, d.source)}: {source.oracleText}
        </p>
      )}
      <p className="dec-sub dec-left" data-proliferate-help>
        {PROLIFERATE_HELP}
      </p>
      <div className="dec-proliferate-actions">
        <button
          type="button"
          className="dec-chip"
          data-proliferate-all
          onClick={() => {
            const all = proliferateAll(d);
            update((u) => ({ ...u, permanents: all.objects, players: all.players }));
          }}
        >
          Choose all
        </button>
        <button
          type="button"
          className="dec-chip"
          data-proliferate-mine
          onClick={() => {
            const own = proliferateMine(d, view);
            update((u) => ({ ...u, permanents: own.objects, players: own.players }));
          }}
        >
          All mine
        </button>
        <button
          type="button"
          className="dec-chip"
          data-proliferate-none
          onClick={() => update((u) => ({ ...u, permanents: [], players: [] }))}
        >
          Choose none
        </button>
      </div>
      {d.legal.length === 0 ? null : (
        <>
          <h3 className="dec-group-title">Permanents with counters</h3>
          <ul className="dec-target-list" aria-label="Permanents with counters">
            {d.legal.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  className="dec-chip"
                  aria-pressed={ui.permanents.includes(id)}
                  onClick={() =>
                    update((u) => ({ ...u, permanents: togglePermanent(u.permanents, d, id) }))
                  }
                  {...hoverProps(id)}
                >
                  {proliferateChipLabel(
                    labels.get(id) ?? nameOf(index, id),
                    index.get(id)?.counters ?? {},
                    index.get(id)?.controller === view.viewer ? 'yours' : "opponent's",
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {players.length === 0 ? null : (
        <>
          <h3 className="dec-group-title">Players with poison counters</h3>
          <ul className="dec-target-list" aria-label="Players with poison counters">
            {players.map((seat) => (
              <li key={`p${seat}`}>
                <button
                  type="button"
                  className="dec-chip"
                  aria-pressed={ui.players.includes(seat)}
                  onClick={() =>
                    update((u) => ({ ...u, players: togglePlayer(u.players, d, seat) }))
                  }
                >
                  {poisonChipLabel(
                    seat,
                    view.viewer,
                    view.seats[seat]?.poison ?? 0,
                    view.seats.length,
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="dec-sub dec-left" data-proliferate-count>
        {`${ui.permanents.length} of ${d.legal.length} permanents and ${ui.players.length} of ${players.length} players chosen`}
      </p>
    </section>
  );
}
