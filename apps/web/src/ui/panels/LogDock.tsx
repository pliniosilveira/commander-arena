import { useEffect, useState } from 'react';
import { useActions, useApp } from '../store-context';
import { LogPanel } from './LogPanel';

/**
 * The game log as a button at the bottom left that opens it in a dialog over the board, so it takes
 * no room while nobody reads it. Esc or the button closes it.
 * The recap of an ended game opens it at a line (`showInLog`).
 */
export function LogDock() {
  const [open, setOpen] = useState(false);
  const line = useApp((s) => s.logLine);
  const { showInLog } = useActions();
  useEffect(() => {
    if (line !== null) setOpen(true);
  }, [line]);
  // Closed, the log lets go of the line, so the same one can be asked for again.
  useEffect(() => {
    if (!open) showInLog(null);
  }, [open, showInLog]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <>
      <button
        type="button"
        className="log-toggle"
        aria-expanded={open}
        aria-controls="game-log-dialog"
        onClick={() => setOpen(!open)}
      >
        Log
      </button>
      {/* Closed, the log stays in the page for screen readers (a live region), out of sight. */}
      <div
        className={open ? 'log-dialog' : 'pnl-visually-hidden'}
        id="game-log-dialog"
        {...(open ? { role: 'dialog', 'aria-label': 'Game log' } : {})}
      >
        <LogPanel line={open ? line : null} />
      </div>
    </>
  );
}
