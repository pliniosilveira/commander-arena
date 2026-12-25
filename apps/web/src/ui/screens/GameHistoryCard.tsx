/**
 * "Help us improve the AI", a small collapsed section at the foot of the Settings screen: how many finished games this device keeps (`game/game-history.ts`), "Share my games" (download
 * them all as one file and open a GitHub issue to attach it to) and "Delete them". Shown only when the page has a history.
 */
import { HISTORY_FILE_NAME } from '@commander-arena/cards';
import { useEffect, useState } from 'react';
import type { GameHistory, HistorySummary } from '../../game/game-history';
import {
  HISTORY_LOCAL_NOTE,
  HISTORY_PUBLIC_WARNING,
  type HistoryIssue,
  historyIssue,
  historySizeText,
} from '../../game/history-issue';
import { VERSION_INFO } from '../../version';
import { useGameHistory } from '../history-context';

interface Prepared {
  readonly file: Blob;
  readonly issue: HistoryIssue;
}

type Step =
  | { readonly kind: 'idle' }
  | { readonly kind: 'submit'; readonly prepared: Prepared | null }
  | { readonly kind: 'clear' };

/** Saves `blob` under `name` through a temporary link: the browser's own download. */
function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function GameHistoryCard() {
  const history = useGameHistory();
  if (history === null) return null;
  return <HistoryCard history={history} />;
}

function HistoryCard({ history }: { history: GameHistory }) {
  const [summary, setSummary] = useState<HistorySummary | null>(null);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [message, setMessage] = useState('');

  useEffect(() => {
    let live = true;
    void history.summary().then((s) => {
      if (live) setSummary(s);
    });
    return () => {
      live = false;
    };
  }, [history]);

  const startSubmit = () => {
    setMessage('');
    setStep({ kind: 'submit', prepared: null });
    // The file is built now, so that the click on "Download and open GitHub" can open the tab at once (a pop-up blocker allows a
    // new tab only inside the click).
    void history.file().then(
      ({ bytes, games }) => {
        const file = new Blob([new Uint8Array(bytes)], { type: 'application/gzip' });
        setStep((s) =>
          s.kind === 'submit'
            ? { kind: 'submit', prepared: { file, issue: historyIssue(games, VERSION_INFO) } }
            : s,
        );
      },
      () => {
        setStep({ kind: 'idle' });
        setMessage('The games could not be read in this browser.');
      },
    );
  };

  const submit = (prepared: Prepared) => {
    download(prepared.file, HISTORY_FILE_NAME);
    const tab = window.open(prepared.issue.url, '_blank');
    if (tab !== null) tab.opener = null;
    setStep({ kind: 'idle' });
    setMessage(
      tab === null
        ? `${HISTORY_FILE_NAME} was downloaded, but the browser blocked the new tab: allow pop-ups for this page and try again.`
        : `${HISTORY_FILE_NAME} was downloaded. Drag it into the issue that opened on GitHub, then press Submit there.`,
    );
  };

  const clear = () => {
    void history.clear().then(() => {
      setSummary({ games: 0, bytes: 0 });
      setStep({ kind: 'idle' });
      setMessage('Your games were deleted from this device.');
    });
  };

  const games = summary?.games ?? 0;
  const count = summary === null ? '' : historySizeText(summary.games, summary.bytes);
  const cancel = (
    <button type="button" className="scr-link" onClick={() => setStep({ kind: 'idle' })}>
      Cancel
    </button>
  );
  return (
    <details className="scr-howto scr-improve" data-testid="game-history">
      <summary>Help us improve the AI</summary>
      <div className="scr-improve-body">
        <p>
          {HISTORY_LOCAL_NOTE} <span data-testid="game-history-count">{count}</span>
        </p>
        {step.kind === 'idle' && games > 0 && (
          <p className="scr-improve-actions">
            <button type="button" className="scr-link" onClick={startSubmit}>
              Share my games
            </button>
            <button
              type="button"
              className="scr-link"
              onClick={() => {
                setMessage('');
                setStep({ kind: 'clear' });
              }}
            >
              Delete them
            </button>
          </p>
        )}
        {step.kind === 'submit' && (
          <>
            <p data-testid="game-history-warning">{HISTORY_PUBLIC_WARNING}</p>
            <p className="scr-improve-actions">
              <button
                type="button"
                className="scr-link"
                data-testid="game-history-submit"
                data-url={step.prepared?.issue.url}
                disabled={step.prepared === null}
                onClick={() => {
                  if (step.prepared !== null) submit(step.prepared);
                }}
              >
                Download {HISTORY_FILE_NAME} and open GitHub
              </button>
              {cancel}
            </p>
          </>
        )}
        {step.kind === 'clear' && (
          <p className="scr-improve-actions">
            <span>Delete them from this device? This cannot be undone.</span>
            <button
              type="button"
              className="scr-link"
              data-testid="game-history-clear"
              onClick={clear}
            >
              Delete
            </button>
            {cancel}
          </p>
        )}
        {message !== '' && <p role="status">{message}</p>}
      </div>
    </details>
  );
}
