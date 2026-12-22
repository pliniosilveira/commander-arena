import { useEffect, useState } from 'react';
import { useApp } from '../store-context';
import { SettingsPanel } from './SettingsPanel';

/**
 * The settings as a button at the bottom left, next to the log's, that opens them in a dialog over
 * the board, so they take no room while nobody changes one. Esc or the button closes it.
 */
export function SettingsDock() {
  const [open, setOpen] = useState(false);
  // The recap of an ended game opens the log at a line: this dialog, open since a concession, would lie over it.
  const line = useApp((s) => s.logLine);
  useEffect(() => {
    if (line !== null) setOpen(false);
  }, [line]);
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
        className="log-toggle settings-toggle"
        aria-expanded={open}
        aria-controls="game-settings-dialog"
        onClick={() => setOpen(!open)}
      >
        Settings
      </button>
      {open && (
        <div
          className="log-dialog settings-dialog"
          id="game-settings-dialog"
          role="dialog"
          aria-label="Game settings"
        >
          <SettingsPanel startOpen />
        </div>
      )}
    </>
  );
}
