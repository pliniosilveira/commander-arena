import { useEffect, useState } from 'react';

/** The keys the game screen answers to: the board's camera (`universe-camera.ts`) and the decision keys (`decisions/keys.ts`). */
const SHORTCUTS: readonly { readonly keys: readonly string[]; readonly does: string }[] = [
  { keys: ['Z'], does: 'Switch between cards at full size and the whole table' },
  { keys: ['H'], does: 'Back to my mat' },
  { keys: ['+', '−'], does: 'Zoom in and out' },
  { keys: ['Space', 'Enter'], does: 'Press the main button (pass priority, confirm)' },
  { keys: ['P'], does: 'Pass the turn (when the button is there)' },
  { keys: ['F'], does: 'Turn Full Control on or off' },
  { keys: ['Esc'], does: 'Cancel the cast or the pass, close a dialog' },
  { keys: ['Ctrl', 'Z'], does: 'Undo the last small action (Cmd+Z on a Mac)' },
];

/**
 * The shortcuts as a button next to the settings' that opens the list in a small dialog over the
 * board. Esc or the button closes it.
 */
export function ShortcutsDock() {
  const [open, setOpen] = useState(false);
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
        className="log-toggle shortcuts-toggle"
        aria-expanded={open}
        aria-controls="game-shortcuts-dialog"
        onClick={() => setOpen(!open)}
      >
        Shortcuts
      </button>
      {open && (
        <div
          className="log-dialog shortcuts-dialog"
          id="game-shortcuts-dialog"
          role="dialog"
          aria-label="Keyboard shortcuts"
        >
          <h2 className="shortcuts-title">Shortcuts</h2>
          <dl className="shortcuts-list">
            {SHORTCUTS.map((s) => (
              <div className="shortcuts-row" key={s.does}>
                <dt>
                  {s.keys.map((k, i) => (
                    <span key={k}>
                      {i > 0 && ' + '}
                      <kbd>{k}</kbd>
                    </span>
                  ))}
                </dt>
                <dd>{s.does}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </>
  );
}
