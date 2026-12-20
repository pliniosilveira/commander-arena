/** The game-over overlay: result, reason, back to the menu, and the request for support. */
import { useEffect, useRef, useState } from 'react';
import { useTableRole } from '../multiplayer-context';
import { useActions, useApp } from '../store-context';
import { useBattleExit } from './battle-exit';
import { eliminationNote, lossReason, OUTCOME_TITLE, outcomeFor } from './game-over-model';
import { SupportLine } from './SupportBox';
import './screens.css';

export function GameOver() {
  // At a multiplayer table the game ends back in the table's lobby (issue 753).
  const atTable = useTableRole() !== null;
  const result = useApp((s) => s.snapshot?.view.result ?? null);
  const seatCount = useApp((s) => s.snapshot?.view.seats.length ?? 2);
  const viewer = useApp((s) => s.snapshot?.view.viewer ?? 0);
  const log = useApp((s) => s.log);
  // A campaign battle goes back to the story with its result (issue 1175).
  const exitBattle = useBattleExit();
  const { backToMenu } = useActions();
  const [dismissed, setDismissed] = useState(false);
  const primary = useRef<HTMLButtonElement>(null);
  const open = result !== null && !dismissed;

  useEffect(() => {
    if (open) primary.current?.focus();
  }, [open]);

  if (result === null) return null;
  const outcome = outcomeFor(result, viewer);
  const reason = lossReason(log, result, viewer, seatCount);
  const note = eliminationNote(outcome, seatCount);

  if (dismissed) {
    return (
      <div className="scr-over-pill" data-outcome={outcome}>
        <span>Game over: {OUTCOME_TITLE[outcome]}</span>
        <button type="button" className="scr-link" onClick={() => setDismissed(false)}>
          Show
        </button>
      </div>
    );
  }

  return (
    <div className="scr-over-backdrop">
      <div
        className="scr-over"
        role="dialog"
        aria-modal="true"
        aria-labelledby="scr-over-title"
        data-outcome={outcome}
      >
        <h2 className="scr-over-title" id="scr-over-title">
          {OUTCOME_TITLE[outcome]}
        </h2>
        {reason !== null && <p className="scr-over-reason">{reason}</p>}
        {note !== null && <p className="scr-over-reason">{note}</p>}
        <div className="scr-over-actions">
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            ref={primary}
            onClick={() => (exitBattle === null ? backToMenu() : exitBattle(false))}
          >
            {exitBattle !== null
              ? 'Back to the story'
              : atTable
                ? 'Back to the lobby'
                : 'Back to menu'}
          </button>
          <button type="button" className="scr-btn" onClick={() => setDismissed(true)}>
            Keep looking at the board
          </button>
        </div>
        <SupportLine />
      </div>
    </div>
  );
}
