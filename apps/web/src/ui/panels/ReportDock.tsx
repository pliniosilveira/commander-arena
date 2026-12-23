import { useEffect, useState } from 'react';
import { type BugReport, bugReport, gameDataBlock } from '../../import/bug-report';
import { VERSION_INFO } from '../../version';
import { useApp } from '../store-context';
import { captureBoard } from './capture-board';

/** A stuck game may never answer, and that is a thing to report: the dialog then opens without the data. */
const GAME_DATA_WAIT_MS = 3000;

/**
 * A "Report issue" button at the bottom right. Pressing it takes a picture of the board first (the browser's screen capture, so the
 * dialog is not in it), then opens a dialog with a text area and a Submit button. Submit opens GitHub's "new issue" page with the
 * description, the build and the game so far (compressed) already in it, and puts the picture on the clipboard to paste into the issue
 * (a link cannot carry an image, and the app has no secret to create the issue itself; `import/bug-report.ts`). A report too long
 * for a link stays in the dialog behind a "Copy full report" button. Esc or Cancel closes the dialog.
 */
export function ReportDock() {
  const gameRecord = useApp((s) => s.gameRecord);
  const [open, setOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [shot, setShot] = useState<Blob | null>(null);
  /** The game's data, ready before Submit: the new tab must open inside the click. Null when it cannot be had. */
  const [game, setGame] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [longReport, setLongReport] = useState<BugReport | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setLongReport(null);
        setNote(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const close = () => {
    setOpen(false);
    setLongReport(null);
    setNote(null);
  };

  const toggle = async () => {
    if (open) return close();
    if (capturing) return;
    // The picture comes first, so the dialog is not in it.
    setCapturing(true);
    const [picture, data] = await Promise.all([
      captureBoard(),
      Promise.race([
        gameRecord()
          .then((record) => (record === null ? null : gameDataBlock(record, VERSION_INFO)))
          .catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), GAME_DATA_WAIT_MS)),
      ]),
    ]);
    setShot(picture);
    setGame(data);
    setCapturing(false);
    setOpen(true);
  };

  const copyText = async (body: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(body);
      return true;
    } catch {
      return false;
    }
  };

  const copyShot = async (): Promise<boolean> => {
    if (shot === null) return false;
    try {
      await navigator.clipboard.write([new ClipboardItem({ [shot.type]: shot })]);
      return true;
    } catch {
      return false;
    }
  };

  const submit = async () => {
    const withShot = shot !== null;
    const report = bugReport({
      description: text,
      version: VERSION_INFO,
      screenshot: withShot,
      game,
    });
    // Open the tab first, in the click's own gesture, then fill the clipboard.
    window.open(report.url, '_blank', 'noopener');
    const shotCopied = await copyShot();
    const lines: string[] = [];
    if (withShot) {
      lines.push(
        shotCopied
          ? 'The screenshot of the board is on your clipboard: paste it into the issue (Ctrl+V).'
          : 'The screenshot could not be copied.',
      );
    }
    if (!report.fitsInLink) {
      setLongReport(report);
      lines.push(
        'The report is too long for a link: after pasting the screenshot, copy the full report below.',
      );
      setNote(lines.join(' '));
      return;
    }
    if (shotCopied) {
      setNote(lines.join(' '));
      return;
    }
    close();
    setText('');
  };

  const copyLong = async () => {
    if (longReport === null) return;
    setNote(
      (await copyText(longReport.body))
        ? 'The full report was copied: paste it into the issue.'
        : 'The report could not be copied.',
    );
  };

  return (
    <>
      <button
        type="button"
        className="log-toggle report-toggle"
        aria-expanded={open}
        aria-controls="report-dialog"
        disabled={capturing}
        onClick={() => void toggle()}
      >
        Report issue
      </button>
      {open && (
        <div
          className="log-dialog report-dialog"
          id="report-dialog"
          role="dialog"
          aria-label="Report an issue"
        >
          <label className="report-label" htmlFor="report-text">
            What went wrong?
          </label>
          <textarea
            id="report-text"
            className="report-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Describe the problem. The build and the game are added for you."
          />
          <p className="report-hint">
            {shot === null
              ? 'No screenshot of the board was taken.'
              : 'A screenshot of the board was taken (without this dialog).'}{' '}
            {game === null
              ? 'The data of this game could not be added.'
              : 'The data of this game (the decks and the moves so far) is added.'}{' '}
            This opens a new issue on GitHub; you press Submit there (a GitHub account is needed).
          </p>
          {note !== null && (
            <p className="report-hint" role="status">
              {note}
            </p>
          )}
          <div className="report-actions">
            {longReport !== null && (
              <button type="button" onClick={() => void copyLong()}>
                Copy full report
              </button>
            )}
            <button type="button" onClick={close}>
              {note === null ? 'Cancel' : 'Close'}
            </button>
            <button type="button" className="report-submit" onClick={() => void submit()}>
              Submit
            </button>
          </div>
        </div>
      )}
    </>
  );
}
