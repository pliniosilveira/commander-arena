import { BarButtons } from './BarButtons';
import type { BarModel } from './model';

interface ActionBarProps {
  readonly bar: BarModel | null;
  /** What the opponent is doing when the game waits for them (a search, a discard), if known. */
  readonly waiting?: string | null;
  readonly passing: boolean;
  /**
   * The status line while the player waits on the game (`waitingStatus`): "Waiting for Opponent 2",
   * "Opponent 2: Claude is planning". Null or absent shows nothing.
   */
  readonly status?: string | null;
  /** True while the Claude opponent waits on Claude (issue 624): marks the line `data-planning`. */
  readonly planning?: boolean;
  /**
   * True while the game has not answered the player's action yet (`awaitingReply`): the bar is marked
   * busy. The buttons come locked in `bar` (`lockedBar`).
   */
  readonly awaiting?: boolean;
  /** True while a "Pass turn" runs (issue 46): the bar says so and offers to cancel it. */
  readonly passTurn: boolean;
  readonly onCancelPassTurn: () => void;
  readonly onSeize: () => void;
}

/**
 * The waiting line (D-174): "Waiting for Opponent 2…". Its box is always there, one line tall, and a
 * polite live region from the start, so the line appears and goes without moving anything in the dock
 * and a screen reader announces it. The dots stand still under `prefers-reduced-motion`.
 */
export function ThinkingStatus({
  status,
  planning,
}: {
  readonly status: string | null;
  readonly planning: boolean;
}) {
  return (
    <p
      className="dec-thinking"
      role="status"
      aria-live="polite"
      data-thinking={status !== null}
      data-planning={planning && status !== null}
    >
      {status !== null ? (
        <>
          {status}
          <span className="dec-dots" aria-hidden="true">
            <i>.</i>
            <i>.</i>
            <i>.</i>
          </span>
        </>
      ) : null}
    </p>
  );
}

/**
 * The action bar (SPEC 10): the prompt and the single context-sensitive button. Full Control,
 * manual mana, Undo and Concede live in the Settings panel (issue 43).
 */
export function ActionBar(props: ActionBarProps) {
  const { bar, passing, passTurn, waiting = null, status = null, planning = false } = props;
  const awaiting = props.awaiting === true;
  return (
    <section
      className="dec-bar dec-panel"
      aria-label="Actions"
      aria-busy={awaiting}
      data-awaiting={awaiting}
    >
      <ThinkingStatus status={status} planning={planning} />
      {passTurn ? (
        <div className="dec-passturn" role="status">
          <span className="dec-prompt">
            Passing turn… <small>Esc to cancel</small>
          </span>
          <button
            type="button"
            className="dec-btn dec-btn-secondary"
            title="Esc"
            onClick={props.onCancelPassTurn}
          >
            Cancel pass
          </button>
        </div>
      ) : passing ? (
        <button type="button" className="dec-passing" onClick={props.onSeize}>
          Passing… <small>(click to hold priority)</small>
        </button>
      ) : bar === null ? (
        <p className="dec-prompt" role="status">
          {waiting ?? 'Waiting for the game.'}
        </p>
      ) : bar.inOverlay ? null : (
        <>
          <p className="dec-prompt" aria-live="polite">
            {bar.prompt}
          </p>
          {bar.detail === null ? null : <p className="dec-detail">{bar.detail}</p>}
          <div className="dec-bar-actions">
            <BarButtons buttons={bar.buttons} />
            {bar.cancel === null ? null : (
              <button
                type="button"
                className="dec-btn dec-btn-secondary"
                title="Esc"
                onClick={bar.cancel.run}
              >
                {bar.cancel.label}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
