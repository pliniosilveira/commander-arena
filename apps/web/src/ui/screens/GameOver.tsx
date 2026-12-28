/** The game-over overlay: result, reason, back to the menu, the recap of the game, and the request for support. */
import { useEffect, useRef, useState } from 'react';
import { useEffectsBusy } from '../board/effects-busy';
import { useTableRole } from '../multiplayer-context';
import { playEndMusic, stopEndMusic } from '../panels/game-end-music';
import { useActions, useApp } from '../store-context';
import { useBattleExit } from './battle-exit';
import {
  eliminationNote,
  lossReason,
  OUTCOME_TITLE,
  outcomeFor,
  ownResult,
} from './game-over-model';
import { Recap } from './Recap';
import { logLineOf } from './recap-model';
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
  const { backToMenu, showInLog, playOn: letAiPlay, stopWatching } = useActions();
  const view = useApp((s) => s.snapshot?.view ?? null);
  const recap = useApp((s) => s.snapshot?.recap ?? null);
  const playOn = useApp((s) => s.snapshot?.playOn);
  const canPlayOn = useApp((s) => s.canPlayOn);
  const watching = useApp((s) => s.watching);
  const claude = useApp((s) => s.snapshot?.claudeStatus !== undefined);
  const [recapOpen, setRecapOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const primary = useRef<HTMLButtonElement>(null);
  const stop = useRef<HTMLButtonElement>(null);
  const watched = watching !== null;
  // The pop-up lets the last blows, deaths and rolls play first.
  const busy = useEffectsBusy();
  const open = result !== null && !dismissed && !watched && !busy;

  useEffect(() => {
    if (open) primary.current?.focus();
  }, [open]);
  // The music of the result starts with the pop-up, once: not again after "Show" or the AI players finishing.
  const outcomeNow = result === null ? null : outcomeFor(ownResult(result, viewer, playOn), viewer);
  const played = useRef(false);
  useEffect(() => {
    if (outcomeNow === null) {
      played.current = false;
      stopEndMusic();
    } else if (open && !played.current) {
      played.current = true;
      playEndMusic(outcomeNow);
    }
  }, [open, outcomeNow]);
  // Leaving the table cuts it off.
  useEffect(() => stopEndMusic, []);
  // The button that started it is gone: the keyboard goes to the one that stops it.
  useEffect(() => {
    if (watched) stop.current?.focus();
  }, [watched]);

  if (result === null || (busy && !watched && !dismissed)) return null;
  const own = ownResult(result, viewer, playOn);
  const outcome = outcomeFor(own, viewer);
  const reason = lossReason(log, own, viewer, seatCount);
  const note = eliminationNote(outcome, result, viewer, seatCount, playOn);

  if (watched) {
    return (
      <div className="scr-over-pill" data-testid="ai-play-on">
        <span>The AI players are finishing the game</span>
        {watching === 'watch' && (
          <button type="button" className="scr-link" onClick={() => void letAiPlay('skip')}>
            Skip to the end
          </button>
        )}
        <button type="button" className="scr-link" ref={stop} onClick={stopWatching}>
          Stop
        </button>
      </div>
    );
  }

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
        data-recap={recapOpen ? 'open' : undefined}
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
          {canPlayOn && (playOn === 'offered' || playOn === 'running') && (
            <button
              type="button"
              className="scr-btn"
              aria-describedby={claude ? 'scr-over-claude' : undefined}
              onClick={() => void letAiPlay('watch')}
            >
              Let the AI players finish the game
            </button>
          )}
          {canPlayOn && claude && (playOn === 'offered' || playOn === 'running') && (
            <p className="scr-over-reason" id="scr-over-claude">
              Claude keeps playing for the opponents, which uses your API key.
            </p>
          )}
          {recap !== null && (
            <button
              type="button"
              className="scr-btn"
              aria-expanded={recapOpen}
              aria-controls="game-recap"
              onClick={() => setRecapOpen(!recapOpen)}
            >
              {recapOpen ? 'Hide the recap' : 'See the recap'}
            </button>
          )}
        </div>
        {recapOpen && recap !== null && view !== null && (
          <Recap
            recap={recap}
            view={view}
            playOn={playOn}
            onOpenLog={(moment) => {
              // The log is on the board, under this overlay: "Show" brings the recap back.
              setDismissed(true);
              showInLog(logLineOf(log, moment));
            }}
          />
        )}
        <SupportLine />
      </div>
    </div>
  );
}
